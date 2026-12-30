import {
  errorJson,
  getTeamId,
  json,
  mapSupabaseError,
  readJson,
  requireAuth,
} from '../../_lib/supabase.js';
import { enrichTeamsList } from '../../_lib/teams.js';

export async function GET(request, context) {
  const auth = await requireAuth(request);
  if (auth.response) return auth.response;
  const { supabase, user } = auth;
  const teamId = getTeamId(request, context);
  if (!teamId) return errorJson('Team ID is required.', 400);

  try {
    const { data, error } = await supabase
      .from('teams')
      .select('*')
      .eq('id', teamId)
      .single();

    if (error) {
      return errorJson(error.message, mapSupabaseError(error));
    }

    const [team] = await enrichTeamsList(supabase, user, [data]);
    return json({ team });
  } catch (err) {
    console.error('[GET /api/teams/:id]', err);
    return errorJson(err?.message || 'Failed to load team.', 500);
  }
}

export async function PATCH(request, context) {
  const auth = await requireAuth(request);
  if (auth.response) return auth.response;
  const { supabase, user } = auth;
  const teamId = getTeamId(request, context);
  if (!teamId) return errorJson('Team ID is required.', 400);

  try {
    const body = await readJson(request);
    const name = String(body?.name || '').trim();
    if (!name) return errorJson('Team name cannot be empty.', 400);
    if (name.length > 120) return errorJson('Team name must be 120 characters or fewer.', 400);

    const { data, error } = await supabase
      .from('teams')
      .update({ name })
      .eq('id', teamId)
      .select()
      .single();

    if (error) {
      return errorJson(error.message, mapSupabaseError(error));
    }

    const [team] = await enrichTeamsList(supabase, user, [data]);
    return json({ team });
  } catch (err) {
    console.error('[PATCH /api/teams/:id]', err);
    return errorJson(err?.message || 'Failed to update team.', 500);
  }
}

export async function DELETE(request, context) {
  const auth = await requireAuth(request);
  if (auth.response) return auth.response;
  const { supabase } = auth;
  const teamId = getTeamId(request, context);
  if (!teamId) return errorJson('Team ID is required.', 400);

  try {
    const { error } = await supabase.from('teams').delete().eq('id', teamId);
    if (error) {
      return errorJson(error.message, mapSupabaseError(error));
    }
    return json({ deleted: true, id: teamId });
  } catch (err) {
    console.error('[DELETE /api/teams/:id]', err);
    return errorJson(err?.message || 'Failed to delete team.', 500);
  }
}
