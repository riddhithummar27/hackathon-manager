import { logActivity } from '../../_lib/activity.js';
import { deliverInviteEmail, EMAIL_RE } from '../../_lib/email.js';
import {
  errorJson,
  getHackathonId,
  getUserDisplayName,
  json,
  mapSupabaseError,
  readJson,
  requireAuth,
} from '../../_lib/supabase.js';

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
      .select('email,name,role,invited_by_email,created_at')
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

export async function POST(request, context) {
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
    const role = String(body?.role || 'editor').toLowerCase();
    const teammateName = String(body?.name || '').trim() || email.split('@')[0];
    const sendEmail = body?.sendEmail !== false;
    const note = String(body?.message || '').trim().slice(0, 500);

    if (!EMAIL_RE.test(email)) {
      return errorJson('Please provide a valid email address.', 400);
    }
    if (!ROLES.has(role)) {
      return errorJson('Role must be either "editor" or "viewer".', 400);
    }
    if (user.email && email === user.email.toLowerCase()) {
      return errorJson('You are already the owner of this workspace.', 400);
    }

    const inviterEmail = (user.email || '').toLowerCase();
    const inviterName = getUserDisplayName(user);

    const { data: ws } = await supabase
      .from('hackathons')
      .select('name')
      .eq('id', hackathonId)
      .maybeSingle();

    const { data, error } = await supabase
      .from('hackathon_members')
      .insert({
        hackathon_id: hackathonId,
        email,
        name: teammateName,
        role,
        invited_by: user.id,
        invited_by_email: inviterEmail,
      })
      .select('email,name,role,invited_by_email,created_at')
      .single();

    if (error) {
      if (error.code === '23505') {
        return errorJson(`${email} already has access to this workspace.`, 409);
      }
      console.error('[POST /api/hackathons/:id/members]', error);
      return errorJson(error.message, mapSupabaseError(error));
    }

    const appUrl =
      String(body?.origin || '').trim() ||
      request.headers.get('origin') ||
      'https://hackathon-manager-nine.vercel.app';

    const delivery = await deliverInviteEmail({
      toEmail: email,
      teammateName,
      inviterName,
      inviterEmail,
      kind: 'workspace',
      targetName: ws?.name || 'Hackbase Workspace',
      role,
      note,
      appUrl,
      sendEmail,
    });

    await logActivity(supabase, {
      hackathonId,
      user,
      action: 'member.invited',
      summary: `${inviterName} granted ${role} access to ${teammateName} (${email})`,
    });

    return json({ member: data, emailDelivery: delivery }, 201);
  } catch (err) {
    console.error('[POST /api/hackathons/:id/members]', err);
    return errorJson(err?.message || 'Failed to add collaborator.', 500);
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
    const role = String(body?.role || '').toLowerCase();

    if (!EMAIL_RE.test(email)) {
      return errorJson('Valid member email is required.', 400);
    }
    if (!ROLES.has(role)) {
      return errorJson('Role must be either "editor" or "viewer".', 400);
    }

    const { data, error } = await supabase
      .from('hackathon_members')
      .update({ role })
      .eq('hackathon_id', hackathonId)
      .eq('email', email)
      .select('email,name,role,invited_by_email,created_at')
      .single();

    if (error) {
      console.error('[PATCH /api/hackathons/:id/members]', error);
      return errorJson(error.message, mapSupabaseError(error));
    }

    await logActivity(supabase, {
      hackathonId,
      user,
      action: 'member.role_updated',
      summary: `${getUserDisplayName(user)} changed ${email} role to ${role}`,
    });

    return json({ member: data });
  } catch (err) {
    console.error('[PATCH /api/hackathons/:id/members]', err);
    return errorJson(err?.message || 'Failed to update member role.', 500);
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
    return errorJson(err?.message || 'Failed to remove collaborator.', 500);
  }
}
