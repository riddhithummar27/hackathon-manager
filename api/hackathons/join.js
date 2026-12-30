import {
  errorJson,
  json,
  mapSupabaseError,
  normalizeHackathonStatus,
  normalizeJoinCode,
  normalizeMilestones,
  readJson,
  requireAuth,
} from '../_lib/supabase.js';
import { enrichTeamsList } from '../_lib/teams.js';

export async function POST(request) {
  const auth = await requireAuth(request);
  if (auth.response) return auth.response;
  const { supabase, user } = auth;

  try {
    const body = await readJson(request);
    const raw = String(body?.code || '').trim().toUpperCase().replace(/\s+/g, '');
    if (!raw) {
      return errorJson('Please enter a hackathon or team code.', 400);
    }

    let rpcResult = null;
    let rpcError = null;

    if (raw.startsWith('TM-')) {
      const res = await supabase.rpc('join_team_by_code', {
        invite_code: normalizeJoinCode(raw, 'TM'),
      });
      rpcResult = res.data;
      rpcError = res.error;
    } else if (raw.startsWith('HB-')) {
      const res = await supabase.rpc('join_hackathon_by_code', {
        invite_code: normalizeJoinCode(raw, 'HB'),
      });
      rpcResult = res.data;
      rpcError = res.error;
    } else {
      const hackRes = await supabase.rpc('join_hackathon_by_code', {
        invite_code: normalizeJoinCode(raw, 'HB'),
      });
      if (!hackRes.error) {
        rpcResult = hackRes.data;
      } else if ((hackRes.error.message || '').toLowerCase().includes('invalid hackathon code')) {
        const teamRes = await supabase.rpc('join_team_by_code', {
          invite_code: normalizeJoinCode(raw, 'TM'),
        });
        rpcResult = teamRes.data;
        rpcError = teamRes.error;
      } else {
        rpcError = hackRes.error;
      }
    }

    if (rpcError) {
      const msg = rpcError.message || 'Invalid join code. Check the code and try again.';
      const status = msg.toLowerCase().includes('invalid') ? 404 : 400;
      return errorJson(msg, status);
    }

    if (rpcResult.status === 'pending') {
      return json({
        pending: true,
        status: 'pending',
        kind: rpcResult.kind || 'hackathon',
        name: rpcResult.name,
        alreadyRequested: Boolean(rpcResult.already_member),
      });
    }

    if (rpcResult.kind === 'team') {
      const { data: teamRow, error: teamErr } = await supabase
        .from('teams')
        .select('*')
        .eq('id', rpcResult.team_id)
        .single();
      if (teamErr) return errorJson(teamErr.message, mapSupabaseError(teamErr));
      const [team] = await enrichTeamsList(supabase, user, [teamRow]);
      return json({
        pending: false,
        status: 'approved',
        kind: 'team',
        name: rpcResult.name,
        team,
        alreadyMember: Boolean(rpcResult.already_member),
      });
    }

    const { data: hackathon, error: fetchError } = await supabase
      .from('hackathons')
      .select('*')
      .eq('id', rpcResult.hackathon_id)
      .single();

    if (fetchError) {
      return errorJson(fetchError.message, mapSupabaseError(fetchError));
    }

    return json({
      pending: false,
      status: 'approved',
      kind: 'hackathon',
      name: rpcResult.name,
      hackathon: {
        ...hackathon,
        status: normalizeHackathonStatus(hackathon.status),
        milestones: normalizeMilestones(hackathon.milestones),
        access_role: hackathon.user_id === user.id ? 'owner' : rpcResult.role || 'editor',
      },
      alreadyMember: Boolean(rpcResult.already_member),
    });
  } catch (err) {
    console.error('[POST /api/hackathons/join]', err);
    return errorJson(err?.message || 'Failed to join with code.', 500);
  }
}
