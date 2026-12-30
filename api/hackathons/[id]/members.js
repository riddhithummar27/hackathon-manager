import { logActivity } from '../../_lib/activity.js';
import {
  errorJson,
  getHackathonId,
  getUserDisplayName,
  json,
  mapSupabaseError,
  readJson,
  requireAuth,
} from '../../_lib/supabase.js';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const ROLES = new Set(['editor', 'viewer']);

export async function GET(request, context) {
  const auth = await requireAuth(request);
  if (auth.response) return auth.response;
  const { supabase } = auth;
  const hackathonId = getHackathonId(request, context);
  if (!hackathonId) return errorJson('Workspace ID is required.', 400);

  try {
    const { data, error } = await supabase
      .from('hackathon_members')
      .select('email,name,role,status,invited_by_email,created_at')
      .eq('hackathon_id', hackathonId)
      .order('created_at');

    if (error) {
      console.error('[GET /api/hackathons/:id/members]', error);
      return errorJson(error.message, mapSupabaseError(error));
    }
    return json({ members: data || [] });
  } catch (err) {
    console.error('[GET /api/hackathons/:id/members]', err);
    return errorJson(err?.message || 'Failed to load collaborators.', 500);
  }
}

export async function PATCH(request, context) {
  const auth = await requireAuth(request);
  if (auth.response) return auth.response;
  const { supabase, user } = auth;
  const hackathonId = getHackathonId(request, context);
  if (!hackathonId) return errorJson('Workspace ID is required.', 400);

  try {
    const body = await readJson(request);
    const email = String(body?.email || '')
      .trim()
      .toLowerCase();

    if (!EMAIL_RE.test(email)) {
      return errorJson('Valid member email is required.', 400);
    }

    const patch = {};
    if (body?.role !== undefined) {
      const role = String(body.role || '').toLowerCase();
      if (!ROLES.has(role)) {
        return errorJson('Role must be either "editor" or "viewer".', 400);
      }
      patch.role = role;
    }
    if (body?.status !== undefined) {
      if (body.status !== 'approved') {
        return errorJson('Status can only be approved.', 400);
      }
      patch.status = 'approved';
    }

    if (!Object.keys(patch).length) {
      return errorJson('No valid fields provided to update.', 400);
    }

    const { data, error } = await supabase
      .from('hackathon_members')
      .update(patch)
      .eq('hackathon_id', hackathonId)
      .eq('email', email)
      .select('email,name,role,status,invited_by_email,created_at')
      .single();

    if (error) {
      console.error('[PATCH /api/hackathons/:id/members]', error);
      return errorJson(error.message, mapSupabaseError(error));
    }

    await logActivity(supabase, {
      hackathonId,
      user,
      action: patch.status === 'approved' ? 'member.approved' : 'member.role_updated',
      summary:
        patch.status === 'approved'
          ? `${getUserDisplayName(user)} accepted ${email} (${data.role})`
          : `${getUserDisplayName(user)} changed ${email} role to ${data.role}`,
    });

    return json({ member: data });
  } catch (err) {
    console.error('[PATCH /api/hackathons/:id/members]', err);
    return errorJson(err?.message || 'Failed to update member.', 500);
  }
}

export async function DELETE(request, context) {
  const auth = await requireAuth(request);
  if (auth.response) return auth.response;
  const { supabase, user } = auth;
  const hackathonId = getHackathonId(request, context);
  if (!hackathonId) return errorJson('Workspace ID is required.', 400);

  try {
    const url = new URL(request.url);
    const body = await readJson(request);
    const email = String(url.searchParams.get('email') || body?.email || '')
      .trim()
      .toLowerCase();

    if (!email) return errorJson('Member email is required.', 400);

    const { error } = await supabase
      .from('hackathon_members')
      .delete()
      .eq('hackathon_id', hackathonId)
      .eq('email', email);

    if (error) {
      console.error('[DELETE /api/hackathons/:id/members]', error);
      return errorJson(error.message, mapSupabaseError(error));
    }

    await logActivity(supabase, {
      hackathonId,
      user,
      action: 'member.removed',
      summary: `${getUserDisplayName(user)} removed ${email} from workspace`,
    });

    return json({ deleted: true, email });
  } catch (err) {
    console.error('[DELETE /api/hackathons/:id/members]', err);
    return errorJson(err?.message || 'Failed to remove member.', 500);
  }
}
