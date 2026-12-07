import { env } from '../../config/env';

export interface RenderedEmail {
  subject: string;
  html: string;
  text: string;
}

interface LayoutInput {
  companyName: string;
  subject: string;
  heading: string;
  greeting?: string;
  paragraphs: string[];
  action?: { label: string; url: string };
  footnote?: string;
}

const escapeHtml = (value: string): string =>
  value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');

/** Turns an in-app path such as "/leaves/my" into an absolute link. */
export function appUrl(path: string | null | undefined): string {
  const base = env.APP_PUBLIC_URL.replace(/\/+$/, '');
  if (!path) return base;
  if (/^https?:\/\//i.test(path)) return path;
  return `${base}${path.startsWith('/') ? '' : '/'}${path}`;
}

/**
 * One simple, widely compatible layout for every email: table-based, inline
 * styles, no images, and a plain-text alternative.
 */
export function renderLayout(input: LayoutInput): RenderedEmail {
  const brand = escapeHtml(input.companyName);
  const body = input.paragraphs.map((paragraph) => `<p style="margin:0 0 14px;line-height:1.6;">${escapeHtml(paragraph)}</p>`).join('');
  const button = input.action
    ? `<table role="presentation" cellspacing="0" cellpadding="0" style="margin:22px 0 8px;"><tr><td style="border-radius:8px;background:#0e7d57;">
         <a href="${escapeHtml(input.action.url)}" style="display:inline-block;padding:11px 20px;font-weight:600;color:#ffffff;text-decoration:none;border-radius:8px;">${escapeHtml(input.action.label)}</a>
       </td></tr></table>
       <p style="margin:0 0 14px;font-size:12px;color:#64748b;line-height:1.5;">Or open this link: <a href="${escapeHtml(input.action.url)}" style="color:#0c6849;word-break:break-all;">${escapeHtml(input.action.url)}</a></p>`
    : '';

  const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeHtml(input.subject)}</title></head>
<body style="margin:0;padding:0;background:#f5f7f6;font-family:-apple-system,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#0f172a;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#f5f7f6;padding:32px 12px;"><tr><td align="center">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:560px;">
      <tr><td style="padding:0 4px 14px;font-size:15px;font-weight:700;color:#0c6849;">${brand}</td></tr>
      <tr><td style="background:#ffffff;border:1px solid #e2e8f0;border-radius:12px;padding:28px 28px 20px;font-size:15px;">
        <h1 style="margin:0 0 16px;font-size:20px;line-height:1.3;color:#0f172a;">${escapeHtml(input.heading)}</h1>
        ${input.greeting ? `<p style="margin:0 0 14px;">${escapeHtml(input.greeting)}</p>` : ''}
        ${body}
        ${button}
      </td></tr>
      <tr><td style="padding:16px 4px 0;font-size:12px;line-height:1.5;color:#64748b;">
        ${escapeHtml(input.footnote ?? `You received this email from ${input.companyName} HR.`)}
      </td></tr>
    </table>
  </td></tr></table>
</body></html>`;

  const text = [
    input.companyName,
    '',
    input.heading,
    '',
    ...(input.greeting ? [input.greeting, ''] : []),
    ...input.paragraphs.flatMap((paragraph) => [paragraph, '']),
    ...(input.action ? [`${input.action.label}: ${input.action.url}`, ''] : []),
    input.footnote ?? `You received this email from ${input.companyName} HR.`,
  ].join('\n');

  return { subject: input.subject, html, text };
}

export function notificationEmail(input: {
  companyName: string;
  name?: string | null;
  title: string;
  message: string;
  link?: string | null;
}): RenderedEmail {
  return renderLayout({
    companyName: input.companyName,
    subject: input.title,
    heading: input.title,
    greeting: input.name ? `Hi ${input.name},` : undefined,
    paragraphs: [input.message],
    action: input.link ? { label: 'Open in HRMS', url: appUrl(input.link) } : undefined,
    footnote: `You are receiving this because email alerts are turned on for ${input.companyName}. The same message is in your HRMS notifications.`,
  });
}

export function passwordResetEmail(input: { companyName: string; name?: string | null; url: string; minutes: number }): RenderedEmail {
  return renderLayout({
    companyName: input.companyName,
    subject: 'Reset your password',
    heading: 'Reset your password',
    greeting: input.name ? `Hi ${input.name},` : undefined,
    paragraphs: [
      'We received a request to reset the password for your HRMS account.',
      `This link works once and expires in ${input.minutes} minutes.`,
    ],
    action: { label: 'Choose a new password', url: input.url },
    footnote: 'If you did not ask for this, you can ignore this email. Your password will not change.',
  });
}

export function passwordChangedEmail(input: { companyName: string; name?: string | null; when: string }): RenderedEmail {
  return renderLayout({
    companyName: input.companyName,
    subject: 'Your password was changed',
    heading: 'Your password was changed',
    greeting: input.name ? `Hi ${input.name},` : undefined,
    paragraphs: [
      `The password for your HRMS account was reset on ${input.when}. You have been signed out of every device.`,
      'If this was not you, contact your HR administrator immediately.',
    ],
    action: { label: 'Sign in', url: appUrl('/login') },
  });
}

export function testEmail(input: { companyName: string; provider: string }): RenderedEmail {
  return renderLayout({
    companyName: input.companyName,
    subject: `Test email from ${input.companyName} HRMS`,
    heading: 'Email delivery is working',
    paragraphs: [
      `This test was sent through ${input.provider}. If you can read it, employees will receive alerts and password reset links.`,
    ],
    action: { label: 'Open HRMS', url: appUrl('/dashboard') },
  });
}

export function accountInviteEmail(input: { companyName: string; name?: string | null; url: string; hours: number; email: string }): RenderedEmail {
  return renderLayout({
    companyName: input.companyName,
    subject: `Your ${input.companyName} HRMS account is ready`,
    heading: 'Welcome aboard',
    greeting: input.name ? `Hi ${input.name},` : undefined,
    paragraphs: [
      `An HRMS account has been created for you. You sign in with ${input.email}.`,
      `Choose your password to get started. The link works once and expires in ${input.hours} hours; after that, use "Forgot password?" on the sign-in page.`,
    ],
    action: { label: 'Set my password', url: input.url },
    footnote: 'You can view your payslips, apply for leave, clock in and update your profile once you are signed in.',
  });
}

/* ───────────────────────────── Companies & invitations ───────────────────────────── */

/** Sent to the person who registered a company, to confirm the company email address. */
export function companyVerificationEmail(input: { platformName: string; companyName: string; name: string; url: string; hours: number }): RenderedEmail {
  return renderLayout({
    companyName: input.platformName,
    subject: `Confirm ${input.companyName}'s registration`,
    heading: 'Confirm your company email',
    greeting: `Hi ${input.name},`,
    paragraphs: [
      `Thanks for registering ${input.companyName}. Confirm this email address to continue.`,
      `After you confirm, a platform administrator reviews the registration. You will get another email when your workspace is ready. The link expires in ${input.hours} hours.`,
    ],
    action: { label: 'Confirm email address', url: input.url },
    footnote: 'If you did not register a company, you can ignore this email.',
  });
}

/** Sent to platform administrators when a company is waiting for approval. */
export function companyAwaitingApprovalEmail(input: { platformName: string; companyName: string; companyEmail: string; url: string }): RenderedEmail {
  return renderLayout({
    companyName: input.platformName,
    subject: `New company waiting for approval: ${input.companyName}`,
    heading: 'A company is waiting for approval',
    paragraphs: [`${input.companyName} (${input.companyEmail}) has registered and confirmed its email address.`],
    action: { label: 'Review companies', url: input.url },
    footnote: `You received this because you are a ${input.platformName} platform administrator.`,
  });
}

/** Sent to a company's administrator when the platform approves, rejects or suspends the company. */
export function companyStatusEmail(input: {
  platformName: string;
  companyName: string;
  name: string | null;
  status: 'ACTIVE' | 'REJECTED' | 'SUSPENDED';
  reason?: string | null;
  url: string;
}): RenderedEmail {
  const reason = input.reason ? [`Reason given: ${input.reason}`] : [];
  const content =
    input.status === 'ACTIVE'
      ? {
          subject: `${input.companyName} is ready to use`,
          heading: 'Your HRMS workspace is ready',
          paragraphs: [`${input.companyName} has been approved. Sign in to set up your company and invite your team.`],
          action: { label: 'Sign in', url: input.url },
        }
      : input.status === 'REJECTED'
        ? {
            subject: `${input.companyName} registration was not approved`,
            heading: 'Registration not approved',
            paragraphs: [`The registration for ${input.companyName} was not approved.`, ...reason],
          }
        : {
            subject: `${input.companyName} has been suspended`,
            heading: 'Company account suspended',
            paragraphs: [`Access to ${input.companyName}'s HRMS workspace has been suspended.`, ...reason],
          };
  return renderLayout({
    companyName: input.platformName,
    greeting: input.name ? `Hi ${input.name},` : undefined,
    ...content,
  });
}

/** Invitation to join one company's workspace. */
export function invitationEmail(input: { companyName: string; name: string; invitedBy: string | null; url: string; days: number }): RenderedEmail {
  return renderLayout({
    companyName: input.companyName,
    subject: `You're invited to ${input.companyName} HRMS`,
    heading: `Join ${input.companyName}`,
    greeting: `Hi ${input.name},`,
    paragraphs: [
      `${input.invitedBy ?? 'Your HR team'} has invited you to ${input.companyName}'s HRMS, where you can view payslips, apply for leave, clock in and keep your profile up to date.`,
      `Choose a password to activate your account. The invitation expires in ${input.days} days.`,
    ],
    action: { label: 'Accept invitation', url: input.url },
    footnote: 'If you were not expecting this invitation, you can ignore this email.',
  });
}
