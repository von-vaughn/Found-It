import { env } from '../config/env';

const FETCH_ATTEMPTS = 3;

function isMailConfigured(): boolean {
  return Boolean(
    env.GMAIL_USER && env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET && env.GOOGLE_REFRESH_TOKEN,
  );
}

function isConnectionTimeout(error: unknown): boolean {
  const pending = [error];
  const visited = new Set<unknown>();

  while (pending.length > 0) {
    const current = pending.pop();
    if (!current || typeof current !== 'object' || visited.has(current)) continue;
    visited.add(current);

    const details = current as { code?: unknown; cause?: unknown; errors?: unknown };
    if (details.code === 'ETIMEDOUT') return true;
    if (details.cause) pending.push(details.cause);
    if (Array.isArray(details.errors)) pending.push(...details.errors);
  }

  return false;
}

async function fetchGoogle(url: string, init: RequestInit): Promise<Response> {
  for (let attempt = 1; ; attempt += 1) {
    try {
      return await fetch(url, init);
    } catch (error) {
      if (!isConnectionTimeout(error) || attempt >= FETCH_ATTEMPTS) throw error;
      await new Promise((resolve) => setTimeout(resolve, 250 * 2 ** (attempt - 1)));
    }
  }
}

/**
 * Sends the 6-digit verification OTP.
 * Dev fallback: if Gmail OAuth2 isn't configured, prints the OTP to the
 * server console so the flow can be tested without Google credentials.
 * In production, an unconfigured mailer is a fatal misconfiguration: silently
 * logging OTPs would leak live credentials into the logs and no user would
 * ever receive a code.
 */
export function assertMailConfigured(): void {
  if (env.NODE_ENV === 'production' && !isMailConfigured()) {
    throw new Error(
      'Gmail OAuth2 is not configured (GMAIL_USER, GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, GOOGLE_REFRESH_TOKEN are required in production). Refusing to start with a console-only mailer.',
    );
  }
}

// Uses the Gmail REST API (scope: gmail.send) instead of nodemailer SMTP,
// because the stored refresh token lacks the full https://mail.google.com/
// scope that SMTP XOAUTH2 requires. shortcut: tokens must be re-issued with
// that scope if SMTP is ever needed.

let cachedGmailToken: { token: string; expiresAt: number } | null = null;

async function getAccessToken(): Promise<string> {
  if (cachedGmailToken && Date.now() < cachedGmailToken.expiresAt) {
    return cachedGmailToken.token;
  }
  const res = await fetchGoogle('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: env.GOOGLE_CLIENT_ID,
      client_secret: env.GOOGLE_CLIENT_SECRET,
      refresh_token: env.GOOGLE_REFRESH_TOKEN,
      grant_type: 'refresh_token',
    }),
  });
  if (!res.ok) {
    throw new Error(`Gmail token refresh failed: ${res.status} ${await res.text()}`);
  }
  const data = (await res.json()) as { access_token: string; expires_in?: number };
  const ttlMs = Math.max(60, (data.expires_in ?? 3600) - 60) * 1000;
  cachedGmailToken = { token: data.access_token, expiresAt: Date.now() + ttlMs };
  return data.access_token;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function sanitizeHeaderValue(value: string): string {
  return value.replace(/[\r\n]+/g, ' ').trim();
}

async function dispatchGmailMessage(input: {
  to: string;
  subject: string;
  text: string;
  html: string;
  devLog: string;
}): Promise<void> {
  const mailConfigured = isMailConfigured();
  if (env.NODE_ENV !== 'production') {
    console.log(input.devLog);
  }

  if (!mailConfigured) return;

  const boundary = `foundit-${Date.now()}`;
  const rfc822 = [
    `From: ${sanitizeHeaderValue(env.MAIL_FROM)}`,
    `To: ${sanitizeHeaderValue(input.to)}`,
    `Subject: ${sanitizeHeaderValue(input.subject)}`,
    'MIME-Version: 1.0',
    `Content-Type: multipart/alternative; boundary="${boundary}"`,
    '',
    `--${boundary}`,
    'Content-Type: text/plain; charset=utf-8',
    '',
    input.text,
    `--${boundary}`,
    'Content-Type: text/html; charset=utf-8',
    '',
    input.html,
    `--${boundary}--`,
    '',
  ].join('\r\n');

  const res = await fetchGoogle('https://gmail.googleapis.com/gmail/v1/users/me/messages/send', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${await getAccessToken()}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ raw: Buffer.from(rfc822).toString('base64url') }),
  });
  if (!res.ok) {
    throw new Error(`Gmail send failed: ${res.status} ${await res.text()}`);
  }
}

export async function sendOtpEmail(to: string, otp: string, name: string): Promise<void> {
  const safeHtmlName = escapeHtml(name);
  await dispatchGmailMessage({
    to,
    subject: 'Your FoundIt verification code',
    devLog: `[dev-mail] OTP for ${to}: ${otp} (expires in ${env.OTP_EXPIRES_MINUTES} min)`,
    text: `Hi ${name},\n\nYour FoundIt verification code is: ${otp}\n\nIt expires in ${env.OTP_EXPIRES_MINUTES} minutes. If you didn't request this, ignore this email.`,
    html:
      `<p>Hi ${safeHtmlName},</p><p>Your FoundIt verification code is: ` +
      `<strong style="font-size:20px;letter-spacing:4px">${otp}</strong></p>` +
      `<p>It expires in ${env.OTP_EXPIRES_MINUTES} minutes. If you didn't request this, ignore this email.</p>`,
  });
}

export async function sendPasswordResetOtpEmail(to: string, otp: string, name: string): Promise<void> {
  const safeHtmlName = escapeHtml(name);
  await dispatchGmailMessage({
    to,
    subject: 'Your FoundIt password reset code',
    devLog: `[dev-mail] Password reset OTP for ${to}: ${otp} (expires in ${env.OTP_EXPIRES_MINUTES} min)`,
    text: `Hi ${name},\n\nYour FoundIt password reset code is: ${otp}\n\nIt expires in ${env.OTP_EXPIRES_MINUTES} minutes. If you didn't request a password reset, you can safely ignore this email.`,
    html:
      `<p>Hi ${safeHtmlName},</p><p>Your FoundIt password reset code is: ` +
      `<strong style="font-size:20px;letter-spacing:4px">${otp}</strong></p>` +
      `<p>It expires in ${env.OTP_EXPIRES_MINUTES} minutes. If you didn't request a password reset, you can safely ignore this email.</p>`,
  });
}
