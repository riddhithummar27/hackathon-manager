import { EMAIL_RE } from './email.js';
import {
  errorJson,
  getTeamId,
  json,
  mapSupabaseError,
  readJson,
  requireAuth,
} from './supabase.js';
import {
  addHackathonsToTeam,
  enrichTeamsList,
  parseSubmittedMembers,
  sendTeamMemberInvites,
  TEAM_ROLES,
} from './teams.js';

export async function handleTeamGet(request, context) {
  const auth = await requireAuth(request);
  if (auth.response) return auth.response;
  const { supabase, user } = auth;
  const teamId = getTeamId(request, context);
  if (!teamId) return errorJson('Team ID is required.', 400);

  const { data, error } = await supabase.from('teams').select('*').eq('id', teamId).single();
  if (error) return errorJson(error.message, mapSupabaseError(error));

  const [team] = await enrichTeamsList(supabase, user, [data]);
  return json({ team });
}

export async function handleTeamPatch(request, context) {
  const auth = await requireAuth(request);
  if (auth.response) return auth.response;
  const { supabase, user } = auth;
  const teamId = getTeamId(request, context);
  if (!teamId) return errorJson('Team ID is required.', 400);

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
  if (error) return errorJson(error.message, mapSupabaseError(error));

  const [team] = await enrichTeamsList(supabase, user, [data]);
  return json({ team });
}

export async function handleTeamDelete(request, context) {
  const auth = await requireAuth(request);
  if (auth.response) return auth.response;
  const { supabase } = auth;
  const teamId = getTeamId(request, context);
  if (!teamId) return errorJson('Team ID is required.', 400);

  const { error } = await supabase.from('teams').delete().eq('id', teamId);
  if (error) return errorJson(error.message, mapSupabaseError(error));
  return json({ deleted: true, id: teamId });
}

export async function handleTeamMembersPost(request, context) {
  const auth = await requireAuth(request);
  if (auth.response) return auth.response;
  const { supabase, user } = auth;
  const teamId = getTeamId(request, context);
  if (!teamId) return errorJson('Team ID is required.', 400);

  const body = await readJson(request);
  const rawList = Array.isArray(body?.members)
    ? body.members
    : [{ name: body?.name, email: body?.email, role: body?.role || 'editor' }];

  const parsed = parseSubmittedMembers(rawList, user.email);
  if (parsed.errorResponse) return parsed.errorResponse;
  if (!parsed.members.length) return errorJson('Please enter at least one teammate email.', 400);

  const { data: teamRow, error: teamErr } = await supabase
    .from('teams')
    .select('*')
    .eq('id', teamId)
    .single();
  if (teamErr) return errorJson(teamRow ? 'Forbidden' : teamErr.message, mapSupabaseError(teamErr));

  const inviterEmail = (user.email || '').toLowerCase();
  const { data: inserted, error: insertErr } = await supabase
    .from('team_members')
    .insert(
      parsed.members.map((m) => ({
        team_id: teamId,
        email: m.email,
        name: m.name,
        role: m.role,
        invited_by: user.id,
        invited_by_email: inviterEmail,
      }))
    )
    .select('team_id,email,name,role,invited_by_email,created_at');

  if (insertErr) {
    if (insertErr.code === '23505') {
      return errorJson('One of those teammates is already in this team.', 409);
    }
    return errorJson(insertErr.message, mapSupabaseError(insertErr));
  }

  const [enrichedTeam] = await enrichTeamsList(supabase, user, [teamRow]);
  const appUrl =
    String(body?.origin || '').trim() ||
    request.headers.get('origin') ||
    'https://hackathon-manager-nine.vercel.app';

  const inviteSummary = await sendTeamMemberInvites({
    members: inserted || [],
    teamName: teamRow.name,
    hackathons: enrichedTeam?.hackathons || [],
    user,
    note: String(body?.message || '').trim().slice(0, 500),
    appUrl,
    sendEmail: body?.sendEmail !== false,
  });

  return json({ team: enrichedTeam, addedMembers: inserted || [], ...inviteSummary }, 201);
}

export async function handleTeamMembersPatch(request, context) {
  const auth = await requireAuth(request);
  if (auth.response) return auth.response;
  const { supabase } = auth;
  const teamId = getTeamId(request, context);
  if (!teamId) return errorJson('Team ID is required.', 400);

  const body = await readJson(request);
  const email = String(body?.email || '').trim().toLowerCase();
  const role = String(body?.role || '').toLowerCase();
  if (!EMAIL_RE.test(email)) return errorJson('Valid member email is required.', 400);
  if (!TEAM_ROLES.has(role)) return errorJson('Role must be "editor" or "viewer".', 400);

  const { data, error } = await supabase
    .from('team_members')
    .update({ role })
    .eq('team_id', teamId)
    .eq('email', email)
    .select('team_id,email,name,role,invited_by_email,created_at')
    .single();
  if (error) return errorJson(error.message, mapSupabaseError(error));
  return json({ member: data });
}

export async function handleTeamMembersDelete(request, context) {
  const auth = await requireAuth(request);
  if (auth.response) return auth.response;
  const { supabase } = auth;
  const teamId = getTeamId(request, context);
  if (!teamId) return errorJson('Team ID is required.', 400);

  const url = new URL(request.url);
  const body = await readJson(request);
  const email = String(url.searchParams.get('email') || body?.email || '').trim().toLowerCase();
  if (!email) return errorJson('Member email is required.', 400);

  const { error } = await supabase
    .from('team_members')
    .delete()
    .eq('team_id', teamId)
    .eq('email', email);
  if (error) return errorJson(error.message, mapSupabaseError(error));
  return json({ deleted: true, email });
}

export async function handleTeamHackathonsPost(request, context) {
  const auth = await requireAuth(request);
  if (auth.response) return auth.response;
  const { supabase, user } = auth;
  const teamId = getTeamId(request, context);
  if (!teamId) return errorJson('Team ID is required.', 400);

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
  if (teamErr) return errorJson(teamErr.message, mapSupabaseError(teamErr));

  const [team] = await enrichTeamsList(supabase, user, [teamRow]);
  return json({ team, addedHackathons: result.addedHackathons }, 201);
}

export async function handleTeamHackathonsDelete(request, context) {
  const auth = await requireAuth(request);
  if (auth.response) return auth.response;
  const { supabase, user } = auth;
  const teamId = getTeamId(request, context);
  if (!teamId) return errorJson('Team ID is required.', 400);

  const url = new URL(request.url);
  const body = await readJson(request);
  const hackathonId = String(url.searchParams.get('hackathonId') || body?.hackathonId || '').trim();
  if (!hackathonId) return errorJson('Hackathon ID is required.', 400);

  const { error } = await supabase
    .from('team_hackathons')
    .delete()
    .eq('team_id', teamId)
    .eq('hackathon_id', hackathonId);
  if (error) return errorJson(error.message, mapSupabaseError(error));

  const { data: teamRow } = await supabase.from('teams').select('*').eq('id', teamId).single();
  const [team] = teamRow ? await enrichTeamsList(supabase, user, [teamRow]) : [null];
  return json({ deleted: true, hackathonId, team });
}
