import { AuditAction, type User } from '@prisma/client';
import { env } from '../../config/env';
import { ROLE_PERMISSIONS } from '../../config/rbac';
import { logger } from '../../config/logger';
import { prisma } from '../../config/prisma';
import { recordAudit, type RequestMeta } from '../../services/audit.service';
import { ApiError } from '../../utils/ApiError';
import { hashToken, issueTokens, verifyRefreshToken } from '../../utils/jwt';
import { hashPassword, verifyPassword } from '../../utils/password';
import type { AuthCompanySummary, AuthSession, AuthUserPayload } from './auth.types';
import { randomBytes, randomUUID } from 'node:crypto';
import { sha256 } from '../../utils/secrets';
import { companyBlockedMessage } from '../../middleware/auth.middleware';
import { anySenderConfigured, isEmailEnabled, queueEmailToUser } from '../email/email.service';
import { accountInviteEmail, appUrl, passwordChangedEmail, passwordResetEmail } from '../email/email.templates';
import type { ChangePasswordBody, ForgotPasswordBody, LoginBody, ResetPasswordBody } from './auth.validator';

const USER_SELECT = {
  id: true,
  email: true,
  role: true,
  status: true,
  employeeId: true,
  companyId: true,
  isPlatformAdmin: true,
  mustChangePassword: true,
  passwordChangedAt: true,
  tokenVersion: true,
  company: { select: { id: true, name: true, slug: true, logoKey: true, status: true, updatedAt: true } },
  employee: {
    select: {
      id: true,
      employeeCode: true,
      firstName: true,
      lastName: true,
      profilePhotoUrl: true,
      department: { select: { id: true, name: true } },
      designation: { select: { id: true, name: true } },
    },
  },
} as const;

interface CompanyRow {
  id: string;
  name: string;
  slug: string;
  logoKey: string | null;
  status: string;
  updatedAt: Date;
}

type UserWithEmployee = Pick<
  User,
  | 'id'
  | 'email'
  | 'role'
  | 'status'
  | 'employeeId'
  | 'companyId'
  | 'isPlatformAdmin'
  | 'mustChangePassword'
  | 'passwordChangedAt'
  | 'tokenVersion'
> & { employee: AuthUserPayload['employee']; company: CompanyRow | null };

/** Path (under the API prefix) of a company's public logo, versioned so a new upload shows at once. */
export function companyLogoPath(company: { id: string; logoKey: string | null; updatedAt: Date }): string | null {
  return company.logoKey ? `/branding/companies/${company.id}/logo?v=${company.updatedAt.getTime()}` : null;
}

export function companySummary(company: CompanyRow | null): AuthCompanySummary | null {
  if (!company) return null;
  return { id: company.id, name: company.name, slug: company.slug, logoUrl: companyLogoPath(company) };
}

function sanitizeUser(user: UserWithEmployee): AuthUserPayload {
  return {
    id: user.id,
    email: user.email,
    role: user.role,
    mustChangePassword: user.mustChangePassword,
    isPlatformAdmin: user.isPlatformAdmin,
    company: user.isPlatformAdmin ? null : companySummary(user.company),
    employee: user.employee,
    // Platform operators have no company workspace, so no company permissions.
    permissions: user.isPlatformAdmin ? [] : [...ROLE_PERMISSIONS[user.role]],
  };
}

/** Company accounts can only sign in while their company is active. */
function assertCompanyCanSignIn(user: UserWithEmployee): void {
  if (user.isPlatformAdmin) return;
  if (!user.company) throw ApiError.forbidden('Your account is not linked to a company.');
  const blocked = companyBlockedMessage(user.company.status);
  if (blocked) throw ApiError.forbidden(blocked);
}

async function purgeExpiredSessions(): Promise<void> {
  const cutoff = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
  await prisma.refreshToken.deleteMany({ where: { expiresAt: { lt: cutoff } } }).catch(() => undefined);
}

export async function login(credentials: LoginBody, meta: RequestMeta): Promise<AuthSession> {
  const email = credentials.email.trim().toLowerCase();

  const user = await prisma.user.findUnique({
    where: { email },
    select: { ...USER_SELECT, passwordHash: true, failedLoginAttempts: true, lockedUntil: true },
  });

  if (!user) {
    await recordAudit({
      action: AuditAction.LOGIN_FAILED,
      entity: 'User',
      userEmail: email,
      meta,
      newValue: { reason: 'unknown_email' },
    });
    throw ApiError.unauthorized('Invalid email or password');
  }

  if (user.lockedUntil && user.lockedUntil > new Date()) {
    const minutes = Math.max(1, Math.ceil((user.lockedUntil.getTime() - Date.now()) / 60000));
    throw ApiError.tooManyRequests(`Account is locked. Try again in ${minutes} minute(s).`);
  }

  const passwordMatches = await verifyPassword(credentials.password, user.passwordHash);

  if (!passwordMatches) {
    const attempts = user.failedLoginAttempts + 1;
    const shouldLock = attempts >= env.LOGIN_MAX_ATTEMPTS;

    await prisma.user.update({
      where: { id: user.id },
      data: {
        failedLoginAttempts: attempts,
        lockedUntil: shouldLock ? new Date(Date.now() + env.LOGIN_LOCK_MINUTES * 60 * 1000) : null,
      },
    });

    await recordAudit({
      companyId: user.companyId,
      userId: user.id,
      userEmail: user.email,
      action: AuditAction.LOGIN_FAILED,
      entity: 'User',
      entityId: user.id,
      meta,
      newValue: { attempts, locked: shouldLock },
    });

    if (shouldLock) {
      throw ApiError.tooManyRequests(
        `Too many failed attempts. Your account is locked for ${env.LOGIN_LOCK_MINUTES} minutes.`,
      );
    }

    throw ApiError.unauthorized('Invalid email or password');
  }

  if (user.status !== 'ACTIVE') {
    throw ApiError.forbidden('Your account is not active. Contact your administrator.');
  }
  assertCompanyCanSignIn(user);

  const tokens = issueTokens(user);

  await prisma.$transaction([
    prisma.user.update({
      where: { id: user.id },
      data: { failedLoginAttempts: 0, lockedUntil: null, lastLoginAt: new Date() },
    }),
    prisma.refreshToken.create({
      data: {
        userId: user.id,
        tokenHash: hashToken(tokens.refreshToken),
        expiresAt: tokens.refreshTokenExpiresAt,
        ipAddress: meta.ip,
        userAgent: meta.userAgent,
      },
    }),
  ]);

  await recordAudit({
    companyId: user.companyId,
    userId: user.id,
    userEmail: user.email,
    action: AuditAction.LOGIN,
    entity: 'User',
    entityId: user.id,
    meta,
  });

  void purgeExpiredSessions();

  const { passwordHash: _passwordHash, failedLoginAttempts: _attempts, lockedUntil: _locked, ...safe } = user;

  return {
    user: sanitizeUser(safe),
    tokens: { accessToken: tokens.accessToken, expiresIn: tokens.accessTokenExpiresIn },
    refreshToken: tokens.refreshToken,
    refreshTokenExpiresAt: tokens.refreshTokenExpiresAt,
  };
}

/**
 * How long a rotated refresh token is still accepted. Two tabs (or a retried
 * request whose response was lost) can send the same token moments apart;
 * without this the second one looks like theft and signs the user out everywhere.
 */
export const REFRESH_ROTATION_GRACE_MS = 30_000;

/**
 * True when the token was revoked only because it was just rotated, and the
 * session it was rotated into is still alive (not signed out since).
 */
async function isRecentlyRotated(
  stored: { userId: string; expiresAt: Date; replacedAt: Date | null; replacedById: string | null },
  userId: string,
  now: Date,
): Promise<boolean> {
  if (stored.userId !== userId || stored.expiresAt < now) return false;
  if (!stored.replacedAt || !stored.replacedById) return false;
  if (now.getTime() - stored.replacedAt.getTime() > REFRESH_ROTATION_GRACE_MS) return false;

  const successor = await prisma.refreshToken.findUnique({
    where: { id: stored.replacedById },
    select: { revokedAt: true, replacedAt: true },
  });
  // Signed out (or password changed) after the rotation: the successor was revoked without being replaced.
  return Boolean(successor && (successor.revokedAt === null || successor.replacedAt !== null));
}

export async function rotateRefreshToken(
  refreshToken: string | undefined,
  meta: RequestMeta,
): Promise<AuthSession> {
  if (!refreshToken) throw ApiError.unauthorized('Refresh token is missing');

  const payload = verifyRefreshToken(refreshToken);
  const tokenHash = hashToken(refreshToken);

  const stored = await prisma.refreshToken.findUnique({ where: { tokenHash } });
  const now = new Date();

  const isInvalid = !stored || stored.revokedAt !== null || stored.expiresAt < now || stored.userId !== payload.sub;
  const inGrace = isInvalid && stored !== null && (await isRecentlyRotated(stored, payload.sub, now));

  if (isInvalid && !inGrace) {
    if (stored) {
      await prisma.refreshToken.updateMany({
        where: { userId: payload.sub, revokedAt: null },
        data: { revokedAt: now },
      });
      await recordAudit({
        userId: payload.sub,
        action: AuditAction.TOKEN_REFRESH,
        entity: 'RefreshToken',
        entityId: stored.id,
        meta,
        newValue: { outcome: 'reuse_detected', allSessionsRevoked: true },
      });
      logger.warn({ userId: payload.sub }, 'Refresh token reuse detected — all sessions revoked');
    }

    throw ApiError.unauthorized('Your session has expired. Please sign in again.');
  }
  if (!stored) throw ApiError.unauthorized('Your session has expired. Please sign in again.');

  const user = await prisma.user.findUnique({ where: { id: payload.sub }, select: USER_SELECT });

  if (!user) throw ApiError.unauthorized('Account no longer exists');
  if (user.status !== 'ACTIVE') throw ApiError.forbidden('Your account is not active.');
  // A company suspended after sign-in loses access at the next refresh, not in 7 days.
  assertCompanyCanSignIn(user);

  const tokens = issueTokens(user);
  const successorId = randomUUID();

  await prisma.$transaction([
    // A token already rotated (grace window) keeps its original rotation record.
    ...(inGrace
      ? []
      : [
          prisma.refreshToken.update({
            where: { id: stored.id },
            data: { revokedAt: now, replacedAt: now, replacedById: successorId },
          }),
        ]),
    prisma.refreshToken.create({
      data: {
        id: successorId,
        userId: user.id,
        tokenHash: hashToken(tokens.refreshToken),
        expiresAt: tokens.refreshTokenExpiresAt,
        ipAddress: meta.ip,
        userAgent: meta.userAgent,
      },
    }),
  ]);

  await recordAudit({
    companyId: user.companyId,
    userId: user.id,
    userEmail: user.email,
    action: AuditAction.TOKEN_REFRESH,
    entity: 'RefreshToken',
    entityId: stored.id,
    meta,
    newValue: { outcome: inGrace ? 'rotated_in_grace_window' : 'rotated' },
  });

  return {
    user: sanitizeUser(user),
    tokens: { accessToken: tokens.accessToken, expiresIn: tokens.accessTokenExpiresIn },
    refreshToken: tokens.refreshToken,
    refreshTokenExpiresAt: tokens.refreshTokenExpiresAt,
  };
}

export async function logout(userId: string, refreshToken: string | undefined, meta: RequestMeta): Promise<void> {
  if (refreshToken) {
    await prisma.refreshToken
      .updateMany({
        where: { userId, tokenHash: hashToken(refreshToken), revokedAt: null },
        data: { revokedAt: new Date() },
      })
      .catch(() => undefined);
  } else {
    await prisma.refreshToken
      .updateMany({ where: { userId, revokedAt: null }, data: { revokedAt: new Date() } })
      .catch(() => undefined);
  }

  await recordAudit({ userId, action: AuditAction.LOGOUT, entity: 'User', entityId: userId, meta });
}

export async function logoutAll(userId: string, meta: RequestMeta): Promise<void> {
  const result = await prisma.refreshToken.updateMany({
    where: { userId, revokedAt: null },
    data: { revokedAt: new Date() },
  });

  await recordAudit({
    userId,
    action: AuditAction.LOGOUT,
    entity: 'User',
    entityId: userId,
    meta,
    newValue: { sessionsRevoked: result.count, scope: 'all_devices' },
  });
}

export async function getCurrentUser(userId: string): Promise<AuthUserPayload> {
  const user = await prisma.user.findUnique({ where: { id: userId }, select: USER_SELECT });
  if (!user) throw ApiError.notFound('Account not found');
  return sanitizeUser(user);
}

export async function changePassword(
  userId: string,
  payload: ChangePasswordBody,
  meta: RequestMeta,
): Promise<void> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { id: true, email: true, passwordHash: true },
  });

  if (!user) throw ApiError.notFound('Account not found');

  const matches = await verifyPassword(payload.currentPassword, user.passwordHash);
  if (!matches) throw ApiError.unauthorized('Current password is incorrect');

  const passwordHash = await hashPassword(payload.newPassword);
  const now = new Date();

  await prisma.$transaction([
    prisma.user.update({
      where: { id: userId },
      data: {
        passwordHash,
        passwordChangedAt: now,
        mustChangePassword: false,
        tokenVersion: { increment: 1 },
      },
    }),
    prisma.refreshToken.updateMany({ where: { userId, revokedAt: null }, data: { revokedAt: now } }),
  ]);

  await recordAudit({
    userId,
    userEmail: user.email,
    action: AuditAction.PASSWORD_CHANGE,
    entity: 'User',
    entityId: userId,
    meta,
  });
}

/* ───────────────────────────── Self-service password reset ───────────────────────────── */

/** Whether the login page should offer "Forgot password?" (it needs working email). */
export async function passwordResetAvailable(): Promise<{ enabled: boolean }> {
  // The login page is shared by every company, so this only says whether any sender exists.
  return { enabled: await anySenderConfigured() };
}

/**
 * Always resolves the same way whether or not the address has an account, so
 * the endpoint cannot be used to discover who works here.
 */
export async function requestPasswordReset(payload: ForgotPasswordBody, meta: RequestMeta): Promise<void> {
  if (!(await anySenderConfigured())) {
    throw ApiError.unprocessable('Password reset by email is not available. Ask your HR administrator to reset your password.');
  }

  const user = await prisma.user.findUnique({
    where: { email: payload.email },
    select: { id: true, email: true, status: true, companyId: true },
  });
  if (!user || user.status !== 'ACTIVE') return;
  // Same answer as for an unknown address when this account's company cannot send email.
  if (!(await isEmailEnabled(user.companyId))) return;

  const token = randomBytes(32).toString('base64url');
  const expiresAt = new Date(Date.now() + env.PASSWORD_RESET_TTL_MINUTES * 60_000);

  await prisma.$transaction([
    // Only the newest link works.
    prisma.passwordResetToken.updateMany({ where: { userId: user.id, usedAt: null }, data: { usedAt: new Date() } }),
    prisma.passwordResetToken.create({
      data: { userId: user.id, tokenHash: sha256(token), expiresAt, ipAddress: meta.ip || null },
    }),
  ]);

  await queueEmailToUser(user.id, 'PASSWORD_RESET', ({ name, companyName }) =>
    passwordResetEmail({
      companyName,
      name,
      url: appUrl(`/reset-password?token=${encodeURIComponent(token)}`),
      minutes: env.PASSWORD_RESET_TTL_MINUTES,
    }),
  );

  await recordAudit({
    companyId: user.companyId,
    userId: user.id,
    userEmail: user.email,
    action: AuditAction.PASSWORD_RESET,
    entity: 'User',
    entityId: user.id,
    meta,
    newValue: { event: 'RESET_REQUESTED' },
  });
}

export async function resetPassword(payload: ResetPasswordBody, meta: RequestMeta): Promise<void> {
  const record = await prisma.passwordResetToken.findUnique({
    where: { tokenHash: sha256(payload.token) },
    select: {
      id: true,
      userId: true,
      expiresAt: true,
      usedAt: true,
      user: { select: { email: true, status: true, companyId: true } },
    },
  });

  if (!record || record.usedAt || record.expiresAt.getTime() < Date.now() || record.user.status !== 'ACTIVE') {
    throw ApiError.unprocessable('This reset link is invalid or has expired. Request a new one.');
  }

  const passwordHash = await hashPassword(payload.newPassword);
  const now = new Date();

  await prisma.$transaction([
    prisma.user.update({
      where: { id: record.userId },
      data: {
        passwordHash,
        passwordChangedAt: now,
        mustChangePassword: false,
        failedLoginAttempts: 0,
        lockedUntil: null,
        tokenVersion: { increment: 1 },
      },
    }),
    prisma.passwordResetToken.updateMany({ where: { userId: record.userId, usedAt: null }, data: { usedAt: now } }),
    prisma.refreshToken.updateMany({ where: { userId: record.userId, revokedAt: null }, data: { revokedAt: now } }),
  ]);

  await recordAudit({
    companyId: record.user.companyId,
    userId: record.userId,
    userEmail: record.user.email,
    action: AuditAction.PASSWORD_RESET,
    entity: 'User',
    entityId: record.userId,
    meta,
    newValue: { event: 'RESET_COMPLETED' },
  });

  await queueEmailToUser(record.userId, 'PASSWORD_CHANGED', ({ name, companyName }) =>
    passwordChangedEmail({
      companyName,
      name,
      when: new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium', timeStyle: 'short', timeZone: env.ATTENDANCE_TIMEZONE }).format(now),
    }),
  );
}

/** How long an account invitation link stays valid. */
const INVITE_TTL_HOURS = 72;

/**
 * Emails a new account holder a link to choose their own password. Returns
 * false when email delivery is off, so the caller can tell the admin to issue
 * a one-time password instead.
 */
export async function sendAccountInvite(userId: string): Promise<boolean> {
  if (!(await isEmailEnabled())) return false;
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { id: true, email: true, status: true } });
  if (!user || user.status !== 'ACTIVE') return false;

  const token = randomBytes(32).toString('base64url');
  await prisma.$transaction([
    prisma.passwordResetToken.updateMany({ where: { userId, usedAt: null }, data: { usedAt: new Date() } }),
    prisma.passwordResetToken.create({
      data: { userId, tokenHash: sha256(token), expiresAt: new Date(Date.now() + INVITE_TTL_HOURS * 3_600_000) },
    }),
  ]);

  return queueEmailToUser(userId, 'PASSWORD_RESET', ({ name, companyName }) =>
    accountInviteEmail({
      companyName,
      name,
      email: user.email,
      hours: INVITE_TTL_HOURS,
      url: appUrl(`/reset-password?token=${encodeURIComponent(token)}`),
    }),
  );
}
