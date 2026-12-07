import { AuditAction, EmailProvider, EmailStatus, type EmailConfig, type Prisma } from '@prisma/client';
import { env } from '../../config/env';
import { logger } from '../../config/logger';
import { prisma } from '../../config/prisma';
import { currentCompanyIdOrNull, runAsSystem } from '../../config/tenancy';
import { recordAudit, type RequestMeta } from '../../services/audit.service';
import { ApiError } from '../../utils/ApiError';
import { buildPaginationMeta } from '../../utils/apiResponse';
import { decryptSecret, encryptSecret, maskSecret } from '../../utils/secrets';
import { testEmail, type RenderedEmail } from './email.templates';
import { deliver, type TransportSettings } from './email.transport';
import type { ListEmailLogsQuery, UpdateEmailConfigBody } from './email.validator';

export interface Actor {
  id: string;
  email: string;
}

const MAX_ATTEMPTS = 3;
/** Wait before the 2nd and 3rd attempt. */
const RETRY_DELAYS_MS = [30_000, 120_000];
/** Queued emails older than this are not sent after a restart. */
const RESUME_WINDOW_MS = 24 * 60 * 60 * 1000;
/** Categories whose bodies contain one-time secrets and must not be kept after the last attempt. */
const SENSITIVE_CATEGORIES = new Set(['PASSWORD_RESET', 'COMPANY_VERIFICATION', 'INVITATION']);

export type EmailCategory =
  | 'NOTIFICATION'
  | 'PASSWORD_RESET'
  | 'PASSWORD_CHANGED'
  | 'TEST'
  | 'COMPANY_VERIFICATION'
  | 'COMPANY_STATUS'
  | 'INVITATION';

/* ───────────────────────────── Configuration ───────────────────────────── */

/**
 * Each company has its own email configuration; the row without a company is
 * the platform sender. A company that has not set up email (or turned it off)
 * sends through the platform sender, so invitations and resets still arrive.
 */
type Scope = string | null;

/** The company the current request works for, or null (platform) in a system context. */
const currentScope = (): Scope => currentCompanyIdOrNull();

async function loadConfig(scope: Scope = currentScope()): Promise<EmailConfig | null> {
  return runAsSystem(() => prisma.emailConfig.findFirst({ where: { companyId: scope } }));
}

/** The configuration that will actually send for this company: its own, else the platform's. */
async function resolveSender(scope: Scope): Promise<{ config: EmailConfig; transport: TransportSettings } | null> {
  const own = await loadConfig(scope);
  const ownTransport = transportFrom(own);
  if (own && ownTransport) return { config: own, transport: ownTransport };
  if (scope === null) return null;
  const platform = await loadConfig(null);
  const platformTransport = transportFrom(platform);
  return platform && platformTransport ? { config: platform, transport: platformTransport } : null;
}

/** The company's display name for email greetings and subjects. */
export async function companyName(scope: Scope = currentScope()): Promise<string> {
  if (!scope) return env.APP_NAME;
  const company = await prisma.company.findUnique({ where: { id: scope }, select: { name: true } });
  return company?.name?.trim() || env.APP_NAME;
}

/** Ready-to-use transport settings, or null when email is off or incomplete. */
function transportFrom(config: EmailConfig | null): TransportSettings | null {
  if (!config || config.provider === EmailProvider.DISABLED || !config.fromEmail) return null;
  const sender = { fromName: config.fromName || env.APP_NAME, fromEmail: config.fromEmail, replyTo: config.replyTo };

  if (config.provider === EmailProvider.SMTP) {
    if (!config.smtpHost || !config.smtpPort) return null;
    return {
      provider: 'SMTP',
      host: config.smtpHost,
      port: config.smtpPort,
      secure: config.smtpSecure,
      user: config.smtpUser,
      password: decryptSecret(config.smtpPasswordEnc),
      ...sender,
    };
  }

  const apiKey = decryptSecret(config.brevoApiKeyEnc);
  return apiKey ? { provider: 'BREVO', apiKey, ...sender } : null;
}

export async function isEmailEnabled(scope: Scope = currentScope()): Promise<boolean> {
  return (await resolveSender(scope)) !== null;
}

/** Whether any sender at all (platform or any company) can deliver email. Used by the shared login page. */
export async function anySenderConfigured(): Promise<boolean> {
  const configs = await runAsSystem(() => prisma.emailConfig.findMany({ where: { provider: { not: EmailProvider.DISABLED } } }));
  return configs.some((config) => transportFrom(config) !== null);
}

/** Whether in-app notifications should also be emailed (the company's own switch wins). */
export async function shouldEmailAlerts(scope: Scope = currentScope()): Promise<boolean> {
  const own = await loadConfig(scope);
  if (own && !own.notifyOnAlerts) return false;
  const sender = await resolveSender(scope);
  return sender !== null && (own !== null || sender.config.notifyOnAlerts);
}

/** What the Settings page shows. Secrets are never returned, only whether one is stored. */
export async function getEmailConfig() {
  const scope = currentScope();
  const config = await loadConfig(scope);
  const ownReady = transportFrom(config) !== null;
  const usingPlatformSender = !ownReady && scope !== null && transportFrom(await loadConfig(null)) !== null;
  const brevoKey = decryptSecret(config?.brevoApiKeyEnc);
  return {
    provider: config?.provider ?? EmailProvider.DISABLED,
    fromName: config?.fromName ?? '',
    fromEmail: config?.fromEmail ?? '',
    replyTo: config?.replyTo ?? '',
    smtpHost: config?.smtpHost ?? '',
    smtpPort: config?.smtpPort ?? 587,
    smtpSecure: config?.smtpSecure ?? false,
    smtpUser: config?.smtpUser ?? '',
    hasSmtpPassword: Boolean(config?.smtpPasswordEnc),
    hasBrevoApiKey: Boolean(config?.brevoApiKeyEnc),
    brevoApiKeyHint: maskSecret(brevoKey),
    /** True when a stored secret can no longer be decrypted (encryption key changed). */
    secretsUnreadable: Boolean(
      (config?.smtpPasswordEnc && decryptSecret(config.smtpPasswordEnc) === null) || (config?.brevoApiKeyEnc && brevoKey === null),
    ),
    notifyOnAlerts: config?.notifyOnAlerts ?? true,
    isReady: ownReady,
    /** Email still goes out through the platform sender while this company has none of its own. */
    usingPlatformSender,
    updatedAt: config?.updatedAt ?? null,
  };
}

export async function updateEmailConfig(body: UpdateEmailConfigBody, actor: Actor, meta: RequestMeta) {
  const scope = currentScope();
  const existing = await loadConfig(scope);

  const smtpPasswordEnc = body.smtpPassword ? encryptSecret(body.smtpPassword) : (existing?.smtpPasswordEnc ?? null);
  const brevoApiKeyEnc = body.brevoApiKey ? encryptSecret(body.brevoApiKey) : (existing?.brevoApiKeyEnc ?? null);

  if (body.provider === 'BREVO' && !brevoApiKeyEnc) {
    throw ApiError.unprocessable('Enter your Brevo API key');
  }

  const data = {
    provider: body.provider,
    fromName: body.fromName,
    fromEmail: body.fromEmail,
    replyTo: body.replyTo || null,
    smtpHost: body.smtpHost ?? existing?.smtpHost ?? null,
    smtpPort: body.smtpPort ?? existing?.smtpPort ?? null,
    smtpSecure: body.smtpSecure ?? existing?.smtpSecure ?? false,
    smtpUser: body.smtpUser !== undefined ? body.smtpUser || null : (existing?.smtpUser ?? null),
    smtpPasswordEnc,
    brevoApiKeyEnc,
    notifyOnAlerts: body.notifyOnAlerts,
    updatedById: actor.id,
  } satisfies Prisma.EmailConfigUncheckedCreateInput;

  const saved = await runAsSystem(() =>
    existing
      ? prisma.emailConfig.update({ where: { id: existing.id }, data, select: { id: true } })
      : prisma.emailConfig.create({ data: { ...data, companyId: scope }, select: { id: true } }),
  );

  // Which secrets changed is recorded; their values never are.
  await recordAudit({
    userId: actor.id,
    userEmail: actor.email,
    action: AuditAction.SETTINGS_UPDATE,
    entity: 'EmailConfig',
    entityId: saved.id,
    meta,
    oldValue: existing ? { provider: existing.provider, fromEmail: existing.fromEmail, notifyOnAlerts: existing.notifyOnAlerts } : null,
    newValue: {
      provider: body.provider,
      fromEmail: body.fromEmail,
      notifyOnAlerts: body.notifyOnAlerts,
      ...(body.smtpPassword ? { smtpPasswordChanged: true } : {}),
      ...(body.brevoApiKey ? { brevoApiKeyChanged: true } : {}),
    },
  });

  return getEmailConfig();
}

/* ───────────────────────────── Queue & delivery ───────────────────────────── */

const errorMessage = (error: unknown): string => (error instanceof Error ? error.message : String(error)).slice(0, 500);

/**
 * One delivery attempt. Never throws: failures are recorded on the log row and
 * retried with a back-off until MAX_ATTEMPTS.
 */
async function attemptDelivery(id: string): Promise<void> {
  return runAsSystem(() => deliverOne(id));
}

async function deliverOne(id: string): Promise<void> {
  try {
    const row = await prisma.emailLog.findUnique({ where: { id } });
    if (!row || row.status !== EmailStatus.QUEUED || !row.htmlBody) return;

    const transport = (await resolveSender(row.companyId))?.transport ?? null;
    const attempts = row.attempts + 1;

    if (!transport) {
      await prisma.emailLog.update({
        where: { id },
        data: { status: EmailStatus.FAILED, attempts, error: 'Email delivery is turned off or incomplete', htmlBody: null, textBody: null },
      });
      return;
    }

    try {
      const result = await deliver(transport, {
        to: { email: row.toEmail, name: row.toName },
        subject: row.subject,
        html: row.htmlBody,
        text: row.textBody ?? '',
      });
      await prisma.emailLog.update({
        where: { id },
        data: {
          status: EmailStatus.SENT,
          attempts,
          provider: transport.provider,
          providerMessageId: result.messageId,
          error: null,
          sentAt: new Date(),
          htmlBody: null,
          textBody: null,
        },
      });
    } catch (error) {
      const finalAttempt = attempts >= MAX_ATTEMPTS;
      const dropBody = finalAttempt && SENSITIVE_CATEGORIES.has(row.category);
      await prisma.emailLog.update({
        where: { id },
        data: {
          status: finalAttempt ? EmailStatus.FAILED : EmailStatus.QUEUED,
          attempts,
          provider: transport.provider,
          error: errorMessage(error),
          ...(dropBody ? { htmlBody: null, textBody: null } : {}),
        },
      });
      logger.warn({ emailId: id, attempts, err: errorMessage(error) }, 'Email delivery failed');
      if (!finalAttempt) {
        const delay = RETRY_DELAYS_MS[attempts - 1] ?? RETRY_DELAYS_MS[RETRY_DELAYS_MS.length - 1] ?? 60_000;
        setTimeout(() => void attemptDelivery(id), delay).unref();
      }
    }
  } catch (error) {
    logger.error({ emailId: id, err: errorMessage(error) }, 'Email queue error');
  }
}

export interface QueueEmailInput {
  /** Which company sends it; defaults to the current company (none in a system context). */
  companyId?: string | null;
  to: string;
  toName?: string | null;
  category: EmailCategory;
  email: RenderedEmail;
}

/**
 * Queues an email and starts delivering it in the background. Returns false
 * (and stores nothing) when email delivery is turned off. Never throws, so the
 * business action that triggered the email always completes.
 */
export async function queueEmail(input: QueueEmailInput): Promise<boolean> {
  try {
    const scope = input.companyId !== undefined ? input.companyId : currentScope();
    const sender = await resolveSender(scope);
    if (!sender) return false;
    const { transport } = sender;

    const row = await runAsSystem(() => prisma.emailLog.create({
      data: {
        companyId: scope,
        toEmail: input.to,
        toName: input.toName ?? null,
        subject: input.email.subject.slice(0, 200),
        category: input.category,
        htmlBody: input.email.html,
        textBody: input.email.text,
        provider: transport.provider,
      },
      select: { id: true },
    }));

    const job = attemptDelivery(row.id);
    // Tests need the first attempt finished before they assert; the app does not wait.
    if (env.NODE_ENV === 'test') await job;
    return true;
  } catch (error) {
    logger.error({ err: errorMessage(error), category: input.category }, 'Failed to queue email');
    return false;
  }
}

/** Emails the account holder; uses the employee's first name for the greeting. */
export async function queueEmailToUser(
  userId: string,
  category: EmailCategory,
  render: (recipient: { name: string | null; companyName: string }) => RenderedEmail,
): Promise<boolean> {
  // The user's own company sends the email. In a company context the lookup is
  // already limited to that company, so another company's user is never found.
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { email: true, status: true, companyId: true, employee: { select: { firstName: true, lastName: true } } },
  });
  if (!user || user.status !== 'ACTIVE') return false;

  const name = user.employee?.firstName ?? null;
  const fullName = user.employee ? `${user.employee.firstName} ${user.employee.lastName}`.trim() : null;
  return queueEmail({
    companyId: user.companyId,
    to: user.email,
    toName: fullName,
    category,
    email: render({ name, companyName: await companyName(user.companyId) }),
  });
}

/** On start-up: resume recent queued emails, give up on stale ones. */
export async function resumePendingEmails(): Promise<void> {
  return runAsSystem(resumeAll);
}

async function resumeAll(): Promise<void> {
  try {
    const cutoff = new Date(Date.now() - RESUME_WINDOW_MS);
    await prisma.emailLog.updateMany({
      where: { status: EmailStatus.QUEUED, createdAt: { lt: cutoff } },
      data: { status: EmailStatus.FAILED, error: 'Expired before it could be delivered', htmlBody: null, textBody: null },
    });
    const pending = await prisma.emailLog.findMany({
      where: { status: EmailStatus.QUEUED, createdAt: { gte: cutoff } },
      select: { id: true },
      take: 500,
    });
    for (const row of pending) void attemptDelivery(row.id);
    if (pending.length > 0) logger.info({ count: pending.length }, 'Resuming queued emails');
  } catch (error) {
    logger.error({ err: errorMessage(error) }, 'Could not resume queued emails');
  }
}

/* ───────────────────────────── Admin tools ───────────────────────────── */

/** Sends immediately (not queued) so the admin sees the real result straight away. */
export async function sendTestEmail(to: string, actor: Actor, meta: RequestMeta) {
  const scope = currentScope();
  const transport = transportFrom(await loadConfig(scope));
  if (!transport) throw ApiError.unprocessable('Save a complete email configuration before sending a test');

  const providerLabel = transport.provider === 'SMTP' ? `SMTP (${transport.host})` : 'Brevo';
  const email = testEmail({ companyName: await companyName(), provider: providerLabel });
  const row = await runAsSystem(() =>
    prisma.emailLog.create({
      data: { companyId: scope, toEmail: to, subject: email.subject, category: 'TEST', provider: transport.provider, attempts: 1 },
      select: { id: true },
    }),
  );

  try {
    const result = await deliver(transport, { to: { email: to }, ...email });
    await runAsSystem(() =>
      prisma.emailLog.update({
        where: { id: row.id },
        data: { status: EmailStatus.SENT, providerMessageId: result.messageId, sentAt: new Date() },
      }),
    );
    await recordAudit({
      userId: actor.id,
      userEmail: actor.email,
      action: AuditAction.SETTINGS_UPDATE,
      entity: 'EmailConfig',
      entityId: null,
      meta,
      newValue: { event: 'TEST_EMAIL', provider: transport.provider, to },
    });
    return { sent: true as const, provider: transport.provider, messageId: result.messageId };
  } catch (error) {
    const message = errorMessage(error);
    await runAsSystem(() => prisma.emailLog.update({ where: { id: row.id }, data: { status: EmailStatus.FAILED, error: message } }));
    throw ApiError.unprocessable(`The test email could not be sent: ${message}`);
  }
}

export async function listEmailLogs(query: ListEmailLogsQuery) {
  const where: Prisma.EmailLogWhereInput = {
    // A company sees its own emails; the platform console sees platform emails only.
    companyId: currentScope(),
    ...(query.status ? { status: query.status } : {}),
    ...(query.search
      ? {
          OR: [
            { toEmail: { contains: query.search, mode: 'insensitive' } },
            { subject: { contains: query.search, mode: 'insensitive' } },
          ],
        }
      : {}),
  };

  const [items, total] = await Promise.all([
    prisma.emailLog.findMany({
      where,
      select: {
        id: true,
        toEmail: true,
        toName: true,
        subject: true,
        category: true,
        status: true,
        provider: true,
        attempts: true,
        error: true,
        createdAt: true,
        sentAt: true,
        htmlBody: true,
      },
      orderBy: { createdAt: 'desc' },
      skip: (query.page - 1) * query.limit,
      take: query.limit,
    }),
    prisma.emailLog.count({ where }),
  ]);

  return {
    // The body itself is never sent to the browser, only whether a retry is possible.
    items: items.map(({ htmlBody, ...item }) => ({ ...item, canRetry: item.status === EmailStatus.FAILED && htmlBody !== null })),
    meta: buildPaginationMeta(query.page, query.limit, total),
  };
}

export async function retryEmail(id: string) {
  const row = await prisma.emailLog.findFirst({ where: { id, companyId: currentScope() }, select: { id: true, status: true, htmlBody: true } });
  if (!row) throw ApiError.notFound('Email not found');
  if (row.status !== EmailStatus.FAILED) throw ApiError.conflict('Only failed emails can be retried');
  if (!row.htmlBody) throw ApiError.unprocessable('This email can no longer be retried');
  if (!(await isEmailEnabled())) throw ApiError.unprocessable('Email delivery is turned off');

  await prisma.emailLog.update({ where: { id }, data: { status: EmailStatus.QUEUED, attempts: 0, error: null } });
  await attemptDelivery(id);
  const updated = await prisma.emailLog.findUnique({
    where: { id },
    select: { id: true, status: true, attempts: true, error: true, sentAt: true },
  });
  return updated;
}
