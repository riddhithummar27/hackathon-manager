import {
  errorJson,
  getUserDisplayName,
  json,
  mapSupabaseError,
  readJson,
  requireAuth,
} from '../_lib/supabase.js';
import {
  addHackathonsToTeam,
  enrichTeamsList,
  parseSubmittedMembers,
  sendTeamMemberInvites,
} from '../_lib/teams.js';

export async function GET(request) {
  const auth = await requireAuth(request);
  if (auth.response) return auth.response;
  const { supabase, user } = auth;

  try {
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

    const parsed = parseSubmittedMembers(body?.members, user.email);
    if (parsed.errorResponse) return parsed.errorResponse;

    const { data: team, error: teamError } = await supabase
      .from('teams')
      .insert({
        owner_id: user.id,
        name,
      })
      .select()
      .single();

    if (teamError) {
      console.error('[POST /api/teams]', teamError);
      return errorJson(teamError.message, mapSupabaseError(teamError));
    }

    const inviterEmail = (user.email || '').toLowerCase();
    let insertedMembers = [];
    if (parsed.members.length) {
      const { data: memberRows, error: memberError } = await supabase
        .from('team_members')
        .insert(
          parsed.members.map((m) => ({
            team_id: team.id,
            email: m.email,
            name: m.name,
            role: m.role,
            invited_by: user.id,
            invited_by_email: inviterEmail,
          }))
        )
        .select('team_id,email,name,role,invited_by_email,created_at');

      if (memberError) {
        await supabase.from('teams').delete().eq('id', team.id);
        return errorJson(memberError.message, mapSupabaseError(memberError));
      }
      insertedMembers = memberRows || [];
    }

    const hackResult = await addHackathonsToTeam(supabase, user, team.id, {
      newHackathons: body?.newHackathons,
      existingHackathonIds: body?.existingHackathonIds,
    });
    if (hackResult.errorResponse) {
      return hackResult.errorResponse;
    }

    const [enrichedTeam] = await enrichTeamsList(supabase, user, [team]);
    const appUrl =
      String(body?.origin || '').trim() ||
      request.headers.get('origin') ||
      'https://hackathon-manager-nine.vercel.app';

    const inviteSummary = await sendTeamMemberInvites({
      members: insertedMembers,
      teamName: team.name,
      hackathons: enrichedTeam?.hackathons || [],
      user,
      note: String(body?.message || '').trim().slice(0, 500),
      appUrl,
      sendEmail: body?.sendEmail !== false,
    });

    return json(
      {
        team: enrichedTeam,
        inviterName: getUserDisplayName(user),
        ...inviteSummary,
      },
      201
    );
  } catch (err) {
    console.error('[POST /api/teams]', err);
    return errorJson(err?.message || 'Failed to create team.', 500);
  }
}
