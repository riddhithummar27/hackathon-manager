import {
  errorJson,
  getTeamId,
  json,
  mapSupabaseError,
  readJson,
  requireAuth,
} from '../../_lib/supabase.js';
import { addHackathonsToTeam, enrichTeamsList } from '../../_lib/teams.js';

export async function POST(request, context) {
  const auth = await requireAuth(request);
  if (auth.response) return auth.response;
  const { supabase, user } = auth;
  const teamId = getTeamId(request, context);
  if (!teamId) return errorJson('Team ID is required.', 400);

  try {
    const body = await readJson(request);
    const newHackathons = Array.isArray(body?.newHackathons) ? body.newHackathons : [];
    const existingHackathonIds = Array.isArray(body?.existingHackathonIds)
      ? body.existingHackathonIds
      : [];

    if (!newHackathons.some((h) => String(h?.name || '').trim()) && !existingHackathonIds.length) {
      return errorJson('Add at least one new or existing hackathon.', 400);
    }

    const result = await addHackathonsToTeam(supabase, user, teamId, {
      newHackathons,
      existingHackathonIds,
    });
    if (result.errorResponse) return result.errorResponse;

    const { data: teamRow, error: teamErr } = await supabase
      .from('teams')
      .select('*')
      .eq('id', teamId)
      .single();

    if (teamErr) {
      return errorJson(teamErr.message, mapSupabaseError(teamErr));
    }

    const [team] = await enrichTeamsList(supabase, user, [teamRow]);
    return json({ team, addedHackathons: result.addedHackathons }, 201);
  } catch (err) {
    console.error('[POST /api/teams/:id/hackathons]', err);
    return errorJson(err?.message || 'Failed to enter hackathons for team.', 500);
  }
}

export async function DELETE(request, context) {
  const auth = await requireAuth(request);
  if (auth.response) return auth.response;
  const { supabase, user } = auth;
  const teamId = getTeamId(request, context);
  if (!teamId) return errorJson('Team ID is required.', 400);

  try {
    const url = new URL(request.url);
    const body = await readJson(request);
    const hackathonId = String(url.searchParams.get('hackathonId') || body?.hackathonId || '').trim();
    if (!hackathonId) return errorJson('Hackathon ID is required.', 400);

    const { error } = await supabase
      .from('team_hackathons')
      .delete()
      .eq('team_id', teamId)
      .eq('hackathon_id', hackathonId);

    if (error) {
      return errorJson(error.message, mapSupabaseError(error));
    }

    const { data: teamRow } = await supabase
      .from('teams')
      .select('*')
      .eq('id', teamId)
      .single();
    const [team] = teamRow ? await enrichTeamsList(supabase, user, [teamRow]) : [null];
    return json({ deleted: true, hackathonId, team });
  } catch (err) {
    console.error('[DELETE /api/teams/:id/hackathons]', err);
    return errorJson(err?.message || 'Failed to remove hackathon from team.', 500);
  }
}
