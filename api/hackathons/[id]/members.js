import nodemailer from 'nodemailer';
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

function escapeHtml(text) {
  return String(text || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function buildInviteEmailPayload({
  toEmail,
  teammateName,
  inviterName,
  inviterEmail,
  workspaceName,
  role,
  note,
  appUrl,
}) {
  const loginUrl = `${appUrl.replace(/\/+$/, '')}/auth`;
  const subject = `${inviterName} invited you to "${workspaceName}" on Hackbase`;
  const roleDesc =
    role === 'editor'
      ? 'Editor access (can write notes, create folders, and upload files)'
      : 'Viewer access (can read notes and download files)';
  const greeting = teammateName ? `Hi ${teammateName},` : 'Hi there,';
  const personalNote = note ? `\nMessage from ${inviterName}:\n"${note}"\n` : '';

  const text = [
    greeting,
    '',
    `${inviterName} (${inviterEmail}) invited you to collaborate on "${workspaceName}" in Hackbase.`,
    `Role: ${roleDesc}`,
    personalNote,
    `Sign in using this email (${toEmail}) to open the shared workspace:`,
    loginUrl,
    '',
    `— Sent on behalf of ${inviterName} (${inviterEmail})`,
  ]
    .filter((line) => line !== null && line !== undefined)
    .join('\n');

  const html = `
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 520px; margin: 0 auto; padding: 24px; color: #20231f; border: 1px solid #e9e9e4; border-radius: 12px;">
      <p style="font-size: 12px; font-weight: 700; letter-spacing: 1px; color: #858b82; margin: 0 0 8px;">HACKBASE COLLABORATION</p>
      <h2 style="margin: 0 0 12px; font-size: 20px;">You're invited to ${escapeHtml(workspaceName)}</h2>
      <p style="font-size: 14px; line-height: 1.55; margin: 0 0 12px;">
        <strong>${escapeHtml(inviterName)}</strong> (${escapeHtml(inviterEmail)}) granted you <strong>${escapeHtml(role)}</strong> access to collaborate on <strong>${escapeHtml(workspaceName)}</strong>.
      </p>
      ${
        note
          ? `<blockquote style="margin: 12px 0; padding: 10px 14px; background: #f7f7f4; border-left: 3px solid #344b3a; font-size: 13px; color: #394037;">${escapeHtml(note)}</blockquote>`
          : ''
      }
      <p style="font-size: 13px; color: #555b54; margin: 14px 0 18px;">Sign in or create an account with <strong>${escapeHtml(toEmail)}</strong> to see the workspace immediately.</p>
      <a href="${escapeHtml(loginUrl)}" style="display: inline-block; background: #344b3a; color: #ffffff; text-decoration: none; font-weight: 600; font-size: 13px; padding: 10px 18px; border-radius: 8px;">Open Hackbase Workspace</a>
    </div>
  `.trim();

  const mailtoUrl = `mailto:${encodeURIComponent(toEmail)}?subject=${encodeURIComponent(
    subject
  )}&body=${encodeURIComponent(text)}`;

  const gmailComposeUrl = `https://mail.google.com/mail/?view=cm&fs=1&to=${encodeURIComponent(
    toEmail
  )}&su=${encodeURIComponent(subject)}&body=${encodeURIComponent(text)}`;

  return { subject, text, html, mailtoUrl, gmailComposeUrl, loginUrl };
}

async function sendSmtpInvite({ toEmail, inviterName, inviterEmail, subject, html, text }) {
  const user = process.env.SMTP_USER || process.env.GMAIL_USER;
  const pass = process.env.SMTP_PASS || process.env.GMAIL_APP_PASSWORD;
  if (!user || !pass) {
    return null;
  }

  const host = process.env.SMTP_HOST || 'smtp.gmail.com';
  const port = Number(process.env.SMTP_PORT || 465);
  const transporter = nodemailer.createTransport({
    host,
    port,
    secure: port === 465,
    auth: { user, pass },
  });

  try {
    const info = await transporter.sendMail({
      from: `"${inviterName.replace(/"/g, '')} via Hackbase" <${user}>`,
      to: toEmail,
      replyTo: inviterEmail,
      subject,
      text,
      html,
    });
    return { sent: true, provider: 'smtp', id: info.messageId || null };
  } catch (err) {
    console.error('[SMTP invite failed]', err);
    return {
      sent: false,
      provider: 'manual',
      error: err?.message || 'SMTP send failed.',
    };
  }
}

async function sendResendInvite({ toEmail, inviterName, inviterEmail, subject, html, text }) {
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) {
    return { sent: false, provider: 'mailto' };
  }

  const fromEmail = process.env.INVITE_FROM_EMAIL || 'onboarding@resend.dev';
  const fromHeader = `${inviterName.replace(/[<>"]/g, '')} via Hackbase <${fromEmail}>`;

  const response = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      from: fromHeader,
      to: [toEmail],
      reply_to: inviterEmail,
      subject,
      html,
      text,
    }),
  });

  if (!response.ok) {
    const errBody = await response.text().catch(() => '');
    console.error('[Resend invite failed]', response.status, errBody);
    return {
      sent: false,
      provider: 'mailto',
      error: `Email provider rejected send (${response.status}).`,
    };
  }

  const data = await response.json().catch(() => ({}));
  return { sent: true, provider: 'resend', id: data.id || null };
}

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

    const emailPayload = buildInviteEmailPayload({
      toEmail: email,
      teammateName,
      inviterName,
      inviterEmail,
      workspaceName: ws?.name || 'Hackbase Workspace',
      role,
      note,
      appUrl,
    });

    let delivery = {
      requested: sendEmail,
      sent: false,
      provider: 'manual',
      toEmail: email,
      inviterEmail,
      inviterName,
      mailtoUrl: emailPayload.mailtoUrl,
      gmailComposeUrl: emailPayload.gmailComposeUrl,
      subject: emailPayload.subject,
      inviteText: emailPayload.text,
      loginUrl: emailPayload.loginUrl,
    };

    if (sendEmail) {
      const smtpResult = await sendSmtpInvite({
        toEmail: email,
        inviterName,
        inviterEmail,
        subject: emailPayload.subject,
        html: emailPayload.html,
        text: emailPayload.text,
      });
      if (smtpResult) {
        delivery = { ...delivery, ...smtpResult };
      } else {
        const resendResult = await sendResendInvite({
          toEmail: email,
          inviterName,
          inviterEmail,
          subject: emailPayload.subject,
          html: emailPayload.html,
          text: emailPayload.text,
        });
        delivery = { ...delivery, ...resendResult };
      }
    }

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
