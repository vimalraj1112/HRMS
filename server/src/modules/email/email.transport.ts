import nodemailer from 'nodemailer';
import { env } from '../../config/env';

export interface OutgoingEmail {
  to: { email: string; name?: string | null };
  subject: string;
  html: string;
  text: string;
}

export interface Sender {
  fromName: string;
  fromEmail: string;
  replyTo?: string | null;
}

export type TransportSettings =
  | ({ provider: 'SMTP'; host: string; port: number; secure: boolean; user: string | null; password: string | null } & Sender)
  | ({ provider: 'BREVO'; apiKey: string } & Sender);

export interface SendResult {
  messageId: string | null;
}

const BREVO_ENDPOINT = 'https://api.brevo.com/v3/smtp/email';
const SEND_TIMEOUT_MS = 20_000;

/**
 * Emails "sent" while running the test suite. Tests assert on this instead of
 * talking to a real mail server.
 */
export const testOutbox: Array<OutgoingEmail & { provider: string }> = [];

async function sendSmtp(settings: Extract<TransportSettings, { provider: 'SMTP' }>, email: OutgoingEmail): Promise<SendResult> {
  const transporter = nodemailer.createTransport({
    host: settings.host,
    port: settings.port,
    secure: settings.secure,
    ...(settings.user ? { auth: { user: settings.user, pass: settings.password ?? '' } } : {}),
    connectionTimeout: SEND_TIMEOUT_MS,
    greetingTimeout: SEND_TIMEOUT_MS,
    socketTimeout: SEND_TIMEOUT_MS,
  });

  try {
    const info = await transporter.sendMail({
      from: { name: settings.fromName, address: settings.fromEmail },
      to: email.to.name ? { name: email.to.name, address: email.to.email } : email.to.email,
      ...(settings.replyTo ? { replyTo: settings.replyTo } : {}),
      subject: email.subject,
      html: email.html,
      text: email.text,
    });
    return { messageId: info.messageId ?? null };
  } finally {
    transporter.close();
  }
}

async function sendBrevo(settings: Extract<TransportSettings, { provider: 'BREVO' }>, email: OutgoingEmail): Promise<SendResult> {
  const response = await fetch(BREVO_ENDPOINT, {
    method: 'POST',
    headers: { 'api-key': settings.apiKey, 'content-type': 'application/json', accept: 'application/json' },
    body: JSON.stringify({
      sender: { name: settings.fromName, email: settings.fromEmail },
      to: [{ email: email.to.email, ...(email.to.name ? { name: email.to.name } : {}) }],
      ...(settings.replyTo ? { replyTo: { email: settings.replyTo } } : {}),
      subject: email.subject,
      htmlContent: email.html,
      textContent: email.text,
    }),
    signal: AbortSignal.timeout(SEND_TIMEOUT_MS),
  });

  const body = (await response.json().catch(() => ({}))) as { messageId?: string; message?: string; code?: string };
  if (!response.ok) {
    throw new Error(`Brevo rejected the email (${response.status}${body.code ? ` ${body.code}` : ''}): ${body.message ?? response.statusText}`);
  }
  return { messageId: body.messageId ?? null };
}

export async function deliver(settings: TransportSettings, email: OutgoingEmail): Promise<SendResult> {
  if (env.NODE_ENV === 'test') {
    testOutbox.push({ ...email, provider: settings.provider });
    return { messageId: `test-${testOutbox.length}` };
  }
  return settings.provider === 'SMTP' ? sendSmtp(settings, email) : sendBrevo(settings, email);
}
