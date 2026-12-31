import { getPendingAdminRequests } from '../_lib/requests.js';
import {
  errorJson,
  generateJoinCode,
  json,
  mapSupabaseError,
  readJson,
  requireAuth,
} from '../_lib/supabase.js';
import { addHackathonsToTeam, enrichTeamsList } from '../_lib/teams.js';

export async function GET(request) {
  const auth = await requireAuth(request);
  if (auth.response) return auth.response;
  const { supabase, user } = auth;

  try {
    const sub = new URL(request.url).searchParams.get('sub') || '';
    if (sub === 'requests') {
      const requests = await getPendingAdminRequests(supabase, user);
      return json({ requests });
    }

    const { data, error } = await supabase
      .from('teams')
      .select('*')
      .order('created_at', { ascending: false });

    if (error) {
      console.error('[GET /api/teams]', error);
      return errorJson(error.message, mapSupabaseError(error));
    }

    const teams = await enrichTeamsList(supabase, user, data);
    return json({ teams });
  } catch (err) {
    console.error('[GET /api/teams]', err);
    return errorJson(err?.message || 'Failed to load teams.', 500);
  }
}

export async function POST(request) {
  const auth = await requireAuth(request);
  if (auth.response) return auth.response;
  const { supabase, user } = auth;

  try {
    const body = await readJson(request);
    const name = String(body?.name || '').trim();
    if (!name) {
      return errorJson('Team name is required.', 400);
    }
    if (name.length > 120) {
      return errorJson('Team name must be 120 characters or fewer.', 400);
    }

    let team = null;
    let teamError = null;
    for (let attempt = 0; attempt < 3; attempt += 1) {
      const result = await supabase
        .from('teams')
        .insert({
          owner_id: user.id,
          name,
          join_code: generateJoinCode('TM'),
        })
        .select()
        .single();
      team = result.data;
      teamError = result.error;
      if (!teamError || teamError.code !== '23505') break;
    }

    if (teamError) {
      console.error('[POST /api/teams]', teamError);
      return errorJson(teamError.message, mapSupabaseError(teamError));
    }

    const hackResult = await addHackathonsToTeam(supabase, user, team.id, {
      newHackathons: body?.newHackathons,
      existingHackathonIds: body?.existingHackathonIds,
    });
    if (hackResult.errorResponse) {
      return hackResult.errorResponse;
    }

    const [enrichedTeam] = await enrichTeamsList(supabase, user, [team]);
    return json({ team: enrichedTeam }, 201);
  } catch (err) {
    console.error('[POST /api/teams]', err);
    return errorJson(err?.message || 'Failed to create team.', 500);
  }
}
