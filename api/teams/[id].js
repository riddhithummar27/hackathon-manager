import { errorJson } from '../_lib/supabase.js';
import {
  handleTeamDelete,
  handleTeamGet,
  handleTeamHackathonsDelete,
  handleTeamHackathonsPost,
  handleTeamMembersDelete,
  handleTeamMembersPatch,
  handleTeamMembersPost,
  handleTeamPatch,
} from '../_lib/teamHandlers.js';

function getSubResource(request) {
  return new URL(request.url).searchParams.get('sub') || '';
}

export async function GET(request, context) {
  try {
    return await handleTeamGet(request, context);
  } catch (err) {
    console.error('[GET /api/teams/:id]', err);
    return errorJson(err?.message || 'Failed to load team.', 500);
  }
}

export async function POST(request, context) {
  try {
    const sub = getSubResource(request);
    if (sub === 'members') return await handleTeamMembersPost(request, context);
    if (sub === 'hackathons') return await handleTeamHackathonsPost(request, context);
    return errorJson('Unsupported team action.', 400);
  } catch (err) {
    console.error('[POST /api/teams/:id]', err);
    return errorJson(err?.message || 'Team request failed.', 500);
  }
}

export async function PATCH(request, context) {
  try {
    const sub = getSubResource(request);
    if (sub === 'members') return await handleTeamMembersPatch(request, context);
    return await handleTeamPatch(request, context);
  } catch (err) {
    console.error('[PATCH /api/teams/:id]', err);
    return errorJson(err?.message || 'Failed to update team.', 500);
  }
}

export async function DELETE(request, context) {
  try {
    const sub = getSubResource(request);
    if (sub === 'members') return await handleTeamMembersDelete(request, context);
    if (sub === 'hackathons') return await handleTeamHackathonsDelete(request, context);
    return await handleTeamDelete(request, context);
  } catch (err) {
    console.error('[DELETE /api/teams/:id]', err);
    return errorJson(err?.message || 'Failed to delete resource.', 500);
  }
}
