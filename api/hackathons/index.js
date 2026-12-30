import { createHackathonRecord } from '../_lib/hackathons.js';
import {
  errorJson,
  json,
  mapSupabaseError,
  normalizeHackathonStatus,
  normalizeMilestones,
  readJson,
  requireAuth,
} from '../_lib/supabase.js';

export async function GET(request) {
  const auth = await requireAuth(request);
  if (auth.response) return auth.response;
  const { supabase, user } = auth;

  try {
    const { data, error } = await supabase
      .from('hackathons')
      .select('*')
      .order('created_at', { ascending: false });

    if (error) {
      console.error('[GET /api/hackathons]', error);
      return errorJson(error.message, mapSupabaseError(error));
    }

    const workspaces = data || [];
    const workspaceIds = workspaces.map((item) => item.id);
    const membershipMap = new Map();
    const teamsByHackathon = new Map();

    if (workspaceIds.length) {
      const userEmail = (user.email || '').toLowerCase();
      const [{ data: directMemberships }, { data: teamLinks }] = await Promise.all([
        userEmail
          ? supabase
              .from('hackathon_members')
              .select('hackathon_id,role')
              .eq('email', userEmail)
              .eq('status', 'approved')
          : Promise.resolve({ data: [] }),
        supabase
          .from('team_hackathons')
          .select('hackathon_id,team_id,teams(id,name,owner_id)')
          .in('hackathon_id', workspaceIds),
      ]);

      for (const m of directMemberships || []) {
        membershipMap.set(m.hackathon_id, m.role);
      }

      const linkedTeamIds = Array.from(
        new Set((teamLinks || []).map((row) => row.team_id).filter(Boolean))
      );
      const teamRoleMap = new Map();
      if (linkedTeamIds.length && userEmail) {
        const { data: teamMemberships } = await supabase
          .from('team_members')
          .select('team_id,role')
          .in('team_id', linkedTeamIds)
          .eq('email', userEmail)
          .eq('status', 'approved');
        for (const tm of teamMemberships || []) {
          teamRoleMap.set(tm.team_id, tm.role);
        }
      }

      for (const row of teamLinks || []) {
        const team = row.teams;
        if (!team) continue;
        const list = teamsByHackathon.get(row.hackathon_id) || [];
        if (!list.some((item) => item.id === team.id)) {
          list.push({ id: team.id, name: team.name });
        }
        teamsByHackathon.set(row.hackathon_id, list);

        const roleFromTeam = team.owner_id === user.id ? 'editor' : teamRoleMap.get(team.id);
        if (roleFromTeam === 'editor') {
          membershipMap.set(row.hackathon_id, 'editor');
        } else if (roleFromTeam === 'viewer' && !membershipMap.has(row.hackathon_id)) {
          membershipMap.set(row.hackathon_id, 'viewer');
        }
      }
    }

    const enriched = workspaces.map((item) => ({
      ...item,
      status: normalizeHackathonStatus(item.status),
      milestones: normalizeMilestones(item.milestones),
      teams: teamsByHackathon.get(item.id) || [],
      access_role:
        item.user_id === user.id ? 'owner' : membershipMap.get(item.id) || 'viewer',
    }));

    return json({ hackathons: enriched });
  } catch (err) {
    console.error('[GET /api/hackathons]', err);
    return errorJson(err?.message || 'Failed to load workspaces.', 500);
  }
}

export async function POST(request) {
  const auth = await requireAuth(request);
  if (auth.response) return auth.response;
  const { supabase, user } = auth;

  try {
    const body = await readJson(request);
    const { hackathon, errorResponse } = await createHackathonRecord(supabase, user, body);
    if (errorResponse) return errorResponse;
    return json({ hackathon }, 201);
  } catch (err) {
    console.error('[POST /api/hackathons]', err);
    return errorJson(err?.message || 'Failed to create workspace.', 500);
  }
}
