import { EMAIL_RE } from '../../_lib/email.js';
import {
  errorJson,
  getTeamId,
  json,
  mapSupabaseError,
  readJson,
  requireAuth,
} from '../../_lib/supabase.js';
import {
  enrichTeamsList,
  parseSubmittedMembers,
  sendTeamMemberInvites,
  TEAM_ROLES,
} from '../../_lib/teams.js';

export async function POST(request, context) {
  const auth = await requireAuth(request);
  if (auth.response) return auth.response;
  const { supabase, user } = auth;
  const teamId = getTeamId(request, context);
  if (!teamId) return errorJson('Team ID is required.', 400);

  try {
    const body = await readJson(request);
    const rawList = Array.isArray(body?.members)
      ? body.members
      : [{ name: body?.name, email: body?.email, role: body?.role || 'editor' }];

    const parsed = parseSubmittedMembers(rawList, user.email);
    if (parsed.errorResponse) return parsed.errorResponse;
    if (!parsed.members.length) {
      return errorJson('Please enter at least one teammate email.', 400);
    }

    const { data: teamRow, error: teamErr } = await supabase
      .from('teams')
      .select('*')
      .eq('id', teamId)
      .single();

    if (teamErr) {
      return errorJson(teamErr.message, mapSupabaseError(teamErr));
    }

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

    return json(
      {
        team: enrichedTeam,
        addedMembers: inserted || [],
        ...inviteSummary,
      },
      201
    );
  } catch (err) {
    console.error('[POST /api/teams/:id/members]', err);
    return errorJson(err?.message || 'Failed to add team member.', 500);
  }
}

export async function PATCH(request, context) {
  const auth = await requireAuth(request);
  if (auth.response) return auth.response;
  const { supabase } = auth;
  const teamId = getTeamId(request, context);
  if (!teamId) return errorJson('Team ID is required.', 400);

  try {
    const body = await readJson(request);
    const email = String(body?.email || '')
      .trim()
      .toLowerCase();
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

    if (error) {
      return errorJson(error.message, mapSupabaseError(error));
    }

    return json({ member: data });
  } catch (err) {
    console.error('[PATCH /api/teams/:id/members]', err);
    return errorJson(err?.message || 'Failed to update member role.', 500);
  }
}

export async function DELETE(request, context) {
  const auth = await requireAuth(request);
  if (auth.response) return auth.response;
  const { supabase } = auth;
  const teamId = getTeamId(request, context);
  if (!teamId) return errorJson('Team ID is required.', 400);

  try {
    const url = new URL(request.url);
    const body = await readJson(request);
    const email = String(url.searchParams.get('email') || body?.email || '')
      .trim()
      .toLowerCase();
    if (!email) return errorJson('Member email is required.', 400);

    const { error } = await supabase
      .from('team_members')
      .delete()
      .eq('team_id', teamId)
      .eq('email', email);

    if (error) {
      return errorJson(error.message, mapSupabaseError(error));
    }

    return json({ deleted: true, email });
  } catch (err) {
    console.error('[DELETE /api/teams/:id/members]', err);
    return errorJson(err?.message || 'Failed to remove team member.', 500);
  }
}
