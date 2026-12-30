import nodemailer from 'nodemailer';

export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function escapeHtml(text) {
  return String(text || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function buildInviteEmailPayload({
  toEmail,
  toEmails,
  teammateName,
  inviterName,
  inviterEmail,
  kind = 'workspace',
  targetName,
  role = 'editor',
  note = '',
  extraLines = [],
  appUrl = 'https://hackathon-manager-nine.vercel.app',
}) {
  const recipients = Array.isArray(toEmails) && toEmails.length ? toEmails : [toEmail].filter(Boolean);
  const recipientStr = recipients.join(',');
  const baseUrl = appUrl.replace(/\/+$/, '');
  const loginUrl = `${baseUrl}/auth`;
  const subject =
    kind === 'team'
      ? `${inviterName} added you to team "${targetName}" on Hackbase`
      : `${inviterName} invited you to "${targetName}" on Hackbase`;
  const roleDesc =
    role === 'editor'
      ? 'Editor access (can collaborate on notes, checklists, and files)'
      : 'Viewer access (can read notes and download files)';
  const greeting = teammateName ? `Hi ${teammateName},` : 'Hi team,';
  const extraBlock = extraLines.length ? `${extraLines.join('\n')}\n` : '';
  const personalNote = note ? `\nMessage from ${inviterName}:\n"${note}"\n` : '';

  const text = [
    greeting,
    '',
    kind === 'team'
      ? `${inviterName} (${inviterEmail}) created team "${targetName}" on Hackbase and added you as a member.`
      : `${inviterName} (${inviterEmail}) invited you to collaborate on "${targetName}" in Hackbase.`,
    `Role: ${roleDesc}`,
    extraBlock,
    personalNote,
    recipients.length === 1
      ? `Sign in using this email (${recipients[0]}) to access your shared workspace:`
      : 'Sign in using your invited email address to access your team and hackathons:',
    loginUrl,
    '',
    `— Sent on behalf of ${inviterName} (${inviterEmail})`,
  ]
    .filter((line) => line !== null && line !== undefined && line !== '')
    .join('\n');

  const htmlExtras = extraLines.length
    ? `<p style="font-size: 13px; color: #394037; margin: 10px 0;">${extraLines
        .map((line) => escapeHtml(line))
        .join('<br />')}</p>`
    : '';

  const html = `
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 520px; margin: 0 auto; padding: 24px; color: #20231f; border: 1px solid #e9e9e4; border-radius: 12px;">
      <p style="font-size: 12px; font-weight: 700; letter-spacing: 1px; color: #858b82; margin: 0 0 8px;">HACKBASE COLLABORATION</p>
      <h2 style="margin: 0 0 12px; font-size: 20px;">You're invited to ${escapeHtml(targetName)}</h2>
      <p style="font-size: 14px; line-height: 1.55; margin: 0 0 12px;">
        <strong>${escapeHtml(inviterName)}</strong> (${escapeHtml(inviterEmail)}) granted you <strong>${escapeHtml(role)}</strong> access to ${kind === 'team' ? 'team' : 'hackathon'} <strong>${escapeHtml(targetName)}</strong>.
      </p>
      ${htmlExtras}
      ${
        note
          ? `<blockquote style="margin: 12px 0; padding: 10px 14px; background: #f7f7f4; border-left: 3px solid #344b3a; font-size: 13px; color: #394037;">${escapeHtml(note)}</blockquote>`
          : ''
      }
      <p style="font-size: 13px; color: #555b54; margin: 14px 0 18px;">Sign in or create an account with <strong>${escapeHtml(recipients.join(', '))}</strong> to start collaborating immediately.</p>
      <a href="${escapeHtml(loginUrl)}" style="display: inline-block; background: #344b3a; color: #ffffff; text-decoration: none; font-weight: 600; font-size: 13px; padding: 10px 18px; border-radius: 8px;">Open Hackbase</a>
    </div>
  `.trim();

  const mailtoUrl = `mailto:${encodeURIComponent(recipientStr)}?subject=${encodeURIComponent(
    subject
  )}&body=${encodeURIComponent(text)}`;

  const gmailComposeUrl = `https://mail.google.com/mail/?view=cm&fs=1&to=${encodeURIComponent(
    recipientStr
  )}&su=${encodeURIComponent(subject)}&body=${encodeURIComponent(text)}`;

  return { subject, text, html, mailtoUrl, gmailComposeUrl, loginUrl };
}

async function sendSmtpEmail({ toEmail, inviterName, inviterEmail, subject, html, text }) {
  const user = process.env.SMTP_USER || process.env.GMAIL_USER;
  const pass = process.env.SMTP_PASS || process.env.GMAIL_APP_PASSWORD;
  if (!user || !pass) return null;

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

async function sendResendEmail({ toEmail, inviterName, inviterEmail, subject, html, text }) {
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

export async function deliverInviteEmail({
  toEmail,
  teammateName,
  inviterName,
  inviterEmail,
  kind = 'workspace',
  targetName,
  role = 'editor',
  note = '',
  extraLines = [],
  appUrl,
  sendEmail = true,
}) {
  const payload = buildInviteEmailPayload({
    toEmail,
    teammateName,
    inviterName,
    inviterEmail,
    kind,
    targetName,
    role,
    note,
    extraLines,
    appUrl,
  });

  let delivery = {
    requested: sendEmail,
    sent: false,
    provider: 'manual',
    toEmail,
    teammateName,
    inviterEmail,
    inviterName,
    mailtoUrl: payload.mailtoUrl,
    gmailComposeUrl: payload.gmailComposeUrl,
    subject: payload.subject,
    inviteText: payload.text,
    loginUrl: payload.loginUrl,
  };

  if (sendEmail) {
    const smtpResult = await sendSmtpEmail({
      toEmail,
      inviterName,
      inviterEmail,
      subject: payload.subject,
      html: payload.html,
      text: payload.text,
    });
    if (smtpResult) {
      delivery = { ...delivery, ...smtpResult };
    } else {
      const resendResult = await sendResendEmail({
        toEmail,
        inviterName,
        inviterEmail,
        subject: payload.subject,
        html: payload.html,
        text: payload.text,
      });
      delivery = { ...delivery, ...resendResult };
    }
  }

  return delivery;
}
