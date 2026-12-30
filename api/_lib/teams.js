import { createHackathonRecord } from './hackathons.js';
import { errorJson, mapSupabaseError, normalizeHackathonStatus, normalizeMilestones } from './supabase.js';

export const TEAM_ROLES = new Set(['editor', 'viewer']);

export async function addHackathonsToTeam(supabase, user, teamId, { newHackathons, existingHackathonIds }) {
  const addedHackathons = [];

  for (const item of Array.isArray(newHackathons) ? newHackathons : []) {
    const name = String(item?.name || '').trim();
    if (!name) continue;
    const created = await createHackathonRecord(supabase, user, {
      id: crypto.randomUUID(),
      name,
      status: item?.status,
      deadline: item?.deadline || null,
      notes: '',
      links: [],
    });
    if (created.errorResponse) {
      return { errorResponse: created.errorResponse };
    }
    addedHackathons.push(created.hackathon);
  }

  const allIdsToLink = [
    ...addedHackathons.map((h) => h.id),
    ...Array.from(
      new Set(
        (Array.isArray(existingHackathonIds) ? existingHackathonIds : [])
          .map((id) => String(id || '').trim())
          .filter(Boolean)
      )
    ),
  ];

  const uniqueIds = Array.from(new Set(allIdsToLink));
  if (uniqueIds.length) {
    const { error: linkError } = await supabase.from('team_hackathons').upsert(
      uniqueIds.map((hackathonId) => ({
        team_id: teamId,
        hackathon_id: hackathonId,
        added_by: user.id,
      })),
      { onConflict: 'team_id,hackathon_id', ignoreDuplicates: true }
    );
    if (linkError) {
      return { errorResponse: errorJson(linkError.message, mapSupabaseError(linkError)) };
    }
  }

  return { addedHackathons, linkedIds: uniqueIds };
}

export async function enrichTeamsList(supabase, user, rawTeams) {
  const teams = rawTeams || [];
  if (!teams.length) return [];

  const teamIds = teams.map((t) => t.id);
  const userEmail = (user.email || '').toLowerCase();

  const [{ data: allMembers }, { data: allLinks }] = await Promise.all([
    supabase
      .from('team_members')
      .select('team_id,email,name,role,status,invited_by_email,created_at')
      .in('team_id', teamIds)
      .order('created_at'),
    supabase
      .from('team_hackathons')
      .select('team_id,hackathon_id,created_at,hackathons(id,name,status,deadline,milestones,join_code,updated_at,user_id)')
      .in('team_id', teamIds)
      .order('created_at', { ascending: false }),
  ]);

  const membersByTeam = new Map();
  for (const m of allMembers || []) {
    const list = membersByTeam.get(m.team_id) || [];
    list.push({ ...m, status: m.status || 'approved' });
    membersByTeam.set(m.team_id, list);
  }

  const hackathonsByTeam = new Map();
  for (const link of allLinks || []) {
    if (!link.hackathons) continue;
    const list = hackathonsByTeam.get(link.team_id) || [];
    list.push({
      ...link.hackathons,
      status: normalizeHackathonStatus(link.hackathons.status),
      milestones: normalizeMilestones(link.hackathons.milestones),
    });
    hackathonsByTeam.set(link.team_id, list);
  }

  return teams.map((team) => {
    const teamMembers = membersByTeam.get(team.id) || [];
    const myMembership = teamMembers.find(
      (m) => m.email === userEmail && m.status === 'approved'
    );
    return {
      ...team,
      access_role: team.owner_id === user.id ? 'owner' : myMembership?.role || 'viewer',
      members: teamMembers,
      hackathons: hackathonsByTeam.get(team.id) || [],
    };
  });
}
