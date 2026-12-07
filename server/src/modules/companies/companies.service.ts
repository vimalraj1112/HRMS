import { randomBytes } from 'node:crypto';
import { AuditAction, type CompanyStatus, type Prisma } from '@prisma/client';
import { env } from '../../config/env';
import { logger } from '../../config/logger';
import { prisma } from '../../config/prisma';
import { currentCompanyId, runAsSystem, runWithCompany } from '../../config/tenancy';
import { recordAudit, type RequestMeta } from '../../services/audit.service';
import { storage } from '../../services/storage.service';
import { ApiError } from '../../utils/ApiError';
import { buildPaginationMeta } from '../../utils/apiResponse';
import { hashPassword } from '../../utils/password';
import { sha256 } from '../../utils/secrets';
import { companyLogoPath } from '../auth/auth.service';
import { isEmailEnabled, queueEmail } from '../email/email.service';
import {
  appUrl,
  companyAwaitingApprovalEmail,
  companyStatusEmail,
  companyVerificationEmail,
} from '../email/email.templates';
import { provisionCompanyDefaults } from './company-defaults';
import { logoExtension } from './logo.upload';
import type {
  ChangeCompanyStatusBody,
  ListCompaniesQuery,
  RegisterCompanyBody,
  UpdateCompanyBody,
  VerifyCompanyEmailBody,
} from './companies.validator';

export interface Actor {
  id: string;
  email: string;
}

const VERIFY_TTL_HOURS = 48;

/* ───────────────────────────── Helpers ───────────────────────────── */

export function slugify(name: string): string {
  return (
    name
      .toLowerCase()
      .normalize('NFKD')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 70) || 'company'
  );
}

async function uniqueSlug(name: string): Promise<string> {
  const base = slugify(name);
  for (let index = 1; index < 1000; index += 1) {
    const slug = index === 1 ? base : `${base}-${index}`;
    if (!(await prisma.company.findUnique({ where: { slug }, select: { id: true } }))) return slug;
  }
  return `${base}-${randomBytes(3).toString('hex')}`;
}

/** "Udhith's Company" -> "UC"; a single word gives its first three letters. */
export function codePrefixFor(name: string): string {
  // Apostrophes join a word ("Udhith's" is one word), other punctuation separates words.
  const words = name.toUpperCase().replace(/['’]/g, '').replace(/[^A-Z\s]/g, ' ').split(/\s+/).filter(Boolean);
  const prefix = words.length > 1 ? words.map((word) => word[0]).join('').slice(0, 4) : (words[0] ?? '').slice(0, 3);
  return prefix.length >= 2 ? prefix : 'EMP';
}

async function platformAdminEmails(): Promise<string[]> {
  const admins = await prisma.user.findMany({
    where: { isPlatformAdmin: true, status: 'ACTIVE' },
    select: { email: true },
  });
  return admins.map((admin) => admin.email);
}

async function notifyPlatformAdmins(company: { name: string; email: string }): Promise<void> {
  const emails = await platformAdminEmails();
  for (const to of emails) {
    await queueEmail({
      companyId: null,
      to,
      category: 'COMPANY_STATUS',
      email: companyAwaitingApprovalEmail({
        platformName: env.APP_NAME,
        companyName: company.name,
        companyEmail: company.email,
        url: appUrl('/platform/companies?status=PENDING_APPROVAL'),
      }),
    });
  }
}

async function storeLogo(companyId: string, file: Express.Multer.File): Promise<string> {
  const key = `companies/${companyId}/logo-${Date.now()}${logoExtension(file)}`;
  await storage().put({ key, body: file.buffer });
  return key;
}

async function removeStoredLogo(key: string | null): Promise<void> {
  // The original single-company logo lives at the storage root and is kept as a file.
  if (!key || !key.startsWith('companies/')) return;
  await storage()
    .remove(key)
    .catch((error: unknown) => logger.warn({ key, err: String(error) }, 'Could not remove old logo'));
}

/* ───────────────────────────── Registration (public) ───────────────────────────── */

/**
 * A new company signs up. Everything is created in one transaction: the
 * company, its starter shift / leave type / checklists, and its first Super
 * Admin. Nobody can sign in until the email is confirmed and a platform
 * administrator approves the company.
 */
export async function registerCompany(body: RegisterCompanyBody, logo: Express.Multer.File | undefined, meta: RequestMeta) {
  return runAsSystem(async () => {
    if (logo) logoExtension(logo); // reject a bad file before creating anything

    const adminEmail = body.adminEmail;
    if (await prisma.user.findUnique({ where: { email: adminEmail }, select: { id: true } })) {
      throw ApiError.conflict('An account with this administrator email already exists. Sign in instead, or use another email.');
    }

    // Without a working platform sender the email step is skipped and the platform admin approves directly.
    const canVerifyByEmail = await isEmailEnabled(null);
    const status: CompanyStatus = canVerifyByEmail ? 'PENDING_VERIFICATION' : 'PENDING_APPROVAL';
    const slug = await uniqueSlug(body.companyName);
    const passwordHash = await hashPassword(body.password);
    const today = new Date();
    const joiningDate = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate()));
    const prefix = codePrefixFor(body.companyName);

    const company = await prisma.$transaction(async (tx) => {
      const created = await tx.company.create({
        data: {
          name: body.companyName,
          slug,
          email: body.companyEmail,
          phone: body.phone ?? null,
          address: body.address ?? null,
          employeeCodePrefix: prefix,
          status,
        },
        select: { id: true, name: true, email: true },
      });

      await runWithCompany(created.id, async () => {
        await provisionCompanyDefaults(tx);
        const employee = await tx.employee.create({
          data: {
            employeeCode: `${prefix}0001`,
            firstName: body.adminFirstName,
            lastName: body.adminLastName,
            email: adminEmail,
            joiningDate,
          },
          select: { id: true },
        });
        await tx.user.create({
          data: {
            email: adminEmail,
            passwordHash,
            role: 'SUPER_ADMIN',
            employeeId: employee.id,
            passwordChangedAt: new Date(),
          },
        });
        await tx.systemSetting.create({
          data: { key: 'companyName', value: body.companyName, description: 'Legal name of the organisation' },
        });
      });
      return created;
    });

    if (logo) {
      const logoKey = await storeLogo(company.id, logo);
      await prisma.company.update({ where: { id: company.id }, data: { logoKey } });
    }

    let verificationEmailSent = false;
    if (canVerifyByEmail) {
      const token = randomBytes(32).toString('base64url');
      await prisma.companyVerificationToken.create({
        data: { companyId: company.id, tokenHash: sha256(token), expiresAt: new Date(Date.now() + VERIFY_TTL_HOURS * 3_600_000) },
      });
      verificationEmailSent = await queueEmail({
        companyId: null,
        to: adminEmail,
        toName: `${body.adminFirstName} ${body.adminLastName}`,
        category: 'COMPANY_VERIFICATION',
        email: companyVerificationEmail({
          platformName: env.APP_NAME,
          companyName: company.name,
          name: body.adminFirstName,
          hours: VERIFY_TTL_HOURS,
          url: appUrl(`/register/verify?token=${encodeURIComponent(token)}`),
        }),
      });
    } else {
      await notifyPlatformAdmins(company);
    }

    await recordAudit({
      companyId: company.id,
      userEmail: adminEmail,
      action: AuditAction.COMPANY_REGISTER,
      entity: 'Company',
      entityId: company.id,
      meta,
      newValue: { name: company.name, status },
    });

    return { companyId: company.id, status, verificationEmailSent };
  });
}

export async function verifyCompanyEmail(body: VerifyCompanyEmailBody, meta: RequestMeta) {
  return runAsSystem(async () => {
    const record = await prisma.companyVerificationToken.findUnique({
      where: { tokenHash: sha256(body.token) },
      select: { id: true, usedAt: true, expiresAt: true, company: { select: { id: true, name: true, email: true, status: true } } },
    });
    if (!record || record.usedAt || record.expiresAt.getTime() < Date.now()) {
      throw ApiError.unprocessable('This confirmation link is invalid or has expired.');
    }

    const { company } = record;
    if (company.status === 'PENDING_VERIFICATION') {
      await prisma.$transaction([
        prisma.company.update({ where: { id: company.id }, data: { status: 'PENDING_APPROVAL', emailVerifiedAt: new Date() } }),
        prisma.companyVerificationToken.updateMany({ where: { companyId: company.id, usedAt: null }, data: { usedAt: new Date() } }),
      ]);
      await recordAudit({ companyId: company.id, action: AuditAction.COMPANY_VERIFY, entity: 'Company', entityId: company.id, meta });
      await notifyPlatformAdmins(company);
      return { status: 'PENDING_APPROVAL' as CompanyStatus };
    }

    await prisma.companyVerificationToken.update({ where: { id: record.id }, data: { usedAt: new Date() } });
    return { status: company.status };
  });
}

/* ───────────────────────────── Own company (company admins) ───────────────────────────── */

const PROFILE_SELECT = {
  id: true,
  name: true,
  slug: true,
  email: true,
  phone: true,
  address: true,
  logoKey: true,
  employeeCodePrefix: true,
  status: true,
  createdAt: true,
  updatedAt: true,
} satisfies Prisma.CompanySelect;

type CompanyProfileRow = Prisma.CompanyGetPayload<{ select: typeof PROFILE_SELECT }>;

function presentProfile(company: CompanyProfileRow) {
  const { logoKey, ...rest } = company;
  return { ...rest, logoUrl: companyLogoPath({ id: company.id, logoKey, updatedAt: company.updatedAt }) };
}

export async function getMyCompany() {
  const company = await prisma.company.findUnique({ where: { id: currentCompanyId() }, select: PROFILE_SELECT });
  if (!company) throw ApiError.notFound('Company not found');
  return presentProfile(company);
}

export async function updateMyCompany(body: UpdateCompanyBody, actor: Actor, meta: RequestMeta) {
  const companyId = currentCompanyId();
  const before = await prisma.company.findUniqueOrThrow({ where: { id: companyId }, select: PROFILE_SELECT });

  const updated = await prisma.company.update({
    where: { id: companyId },
    data: {
      ...(body.name !== undefined ? { name: body.name } : {}),
      ...(body.email !== undefined ? { email: body.email } : {}),
      ...(body.phone !== undefined ? { phone: body.phone || null } : {}),
      ...(body.address !== undefined ? { address: body.address || null } : {}),
      ...(body.employeeCodePrefix !== undefined ? { employeeCodePrefix: body.employeeCodePrefix } : {}),
    },
    select: PROFILE_SELECT,
  });

  // Settings → Company name shows the same name.
  if (body.name !== undefined) {
    await prisma.systemSetting.upsert({
      where: { companyId_key: { companyId, key: 'companyName' } },
      update: { value: body.name, updatedById: actor.id },
      create: { key: 'companyName', value: body.name, description: 'Legal name of the organisation', updatedById: actor.id },
    });
  }

  await recordAudit({
    userId: actor.id,
    userEmail: actor.email,
    action: AuditAction.COMPANY_UPDATE,
    entity: 'Company',
    entityId: companyId,
    meta,
    oldValue: { name: before.name, email: before.email, phone: before.phone, address: before.address, employeeCodePrefix: before.employeeCodePrefix },
    newValue: body,
  });
  return presentProfile(updated);
}

export async function replaceMyLogo(file: Express.Multer.File | undefined, actor: Actor, meta: RequestMeta) {
  if (!file) throw ApiError.badRequest('Choose a logo image to upload');
  const companyId = currentCompanyId();
  const before = await prisma.company.findUniqueOrThrow({ where: { id: companyId }, select: { logoKey: true } });

  const logoKey = await storeLogo(companyId, file);
  const updated = await prisma.company.update({ where: { id: companyId }, data: { logoKey }, select: PROFILE_SELECT });
  await removeStoredLogo(before.logoKey);

  await recordAudit({ userId: actor.id, userEmail: actor.email, action: AuditAction.COMPANY_UPDATE, entity: 'Company', entityId: companyId, meta, newValue: { logo: 'replaced' } });
  return presentProfile(updated);
}

export async function removeMyLogo(actor: Actor, meta: RequestMeta) {
  const companyId = currentCompanyId();
  const before = await prisma.company.findUniqueOrThrow({ where: { id: companyId }, select: { logoKey: true } });
  const updated = await prisma.company.update({ where: { id: companyId }, data: { logoKey: null }, select: PROFILE_SELECT });
  await removeStoredLogo(before.logoKey);

  await recordAudit({ userId: actor.id, userEmail: actor.email, action: AuditAction.COMPANY_UPDATE, entity: 'Company', entityId: companyId, meta, newValue: { logo: 'removed' } });
  return presentProfile(updated);
}

/* ───────────────────────────── Platform console (platform admins) ───────────────────────────── */

/**
 * Platform-wide numbers. Only counts: the platform console never shows any
 * company's employee, attendance, leave or payroll records.
 */
export async function platformStats() {
  const since = new Date(Date.now() - 30 * 24 * 3_600_000);
  const [byStatus, companyUsers, employees, newCompanies] = await Promise.all([
    prisma.company.groupBy({ by: ['status'], _count: { _all: true } }),
    prisma.user.count({ where: { isPlatformAdmin: false } }),
    prisma.employee.count(),
    prisma.company.count({ where: { createdAt: { gte: since } } }),
  ]);
  const counts = Object.fromEntries(byStatus.map((row) => [row.status, row._count._all])) as Partial<Record<CompanyStatus, number>>;
  return {
    companies: {
      total: byStatus.reduce((sum, row) => sum + row._count._all, 0),
      active: counts.ACTIVE ?? 0,
      pendingApproval: counts.PENDING_APPROVAL ?? 0,
      pendingVerification: counts.PENDING_VERIFICATION ?? 0,
      suspended: counts.SUSPENDED ?? 0,
      rejected: counts.REJECTED ?? 0,
      newLast30Days: newCompanies,
    },
    users: companyUsers,
    employees,
  };
}

const LIST_SELECT = {
  ...PROFILE_SELECT,
  emailVerifiedAt: true,
  approvedAt: true,
  statusReason: true,
  _count: { select: { users: true, employees: true } },
} satisfies Prisma.CompanySelect;

async function adminContacts(companyIds: string[]) {
  const admins = await prisma.user.findMany({
    where: { companyId: { in: companyIds }, role: 'SUPER_ADMIN' },
    select: { companyId: true, email: true, employee: { select: { firstName: true, lastName: true } } },
    orderBy: { createdAt: 'asc' },
  });
  const byCompany = new Map<string, { email: string; name: string | null }>();
  for (const admin of admins) {
    if (!admin.companyId || byCompany.has(admin.companyId)) continue;
    byCompany.set(admin.companyId, {
      email: admin.email,
      name: admin.employee ? `${admin.employee.firstName} ${admin.employee.lastName}`.trim() : null,
    });
  }
  return byCompany;
}

function presentListed(row: Prisma.CompanyGetPayload<{ select: typeof LIST_SELECT }>, admin: { email: string; name: string | null } | undefined) {
  const { _count, ...company } = row;
  return { ...presentProfile(company), emailVerifiedAt: row.emailVerifiedAt, approvedAt: row.approvedAt, statusReason: row.statusReason, userCount: _count.users, employeeCount: _count.employees, admin: admin ?? null };
}

export async function listCompanies(query: ListCompaniesQuery) {
  const where: Prisma.CompanyWhereInput = {
    ...(query.status ? { status: query.status } : {}),
    ...(query.search
      ? {
          OR: [
            { name: { contains: query.search, mode: 'insensitive' } },
            { email: { contains: query.search, mode: 'insensitive' } },
            { slug: { contains: query.search, mode: 'insensitive' } },
          ],
        }
      : {}),
  };
  const [rows, total] = await Promise.all([
    prisma.company.findMany({
      where,
      select: LIST_SELECT,
      orderBy: { createdAt: query.sortOrder },
      skip: (query.page - 1) * query.limit,
      take: query.limit,
    }),
    prisma.company.count({ where }),
  ]);
  const admins = await adminContacts(rows.map((row) => row.id));
  return { items: rows.map((row) => presentListed(row, admins.get(row.id))), meta: buildPaginationMeta(query.page, query.limit, total) };
}

export async function getCompanyForPlatform(id: string) {
  const row = await prisma.company.findUnique({ where: { id }, select: LIST_SELECT });
  if (!row) throw ApiError.notFound('Company not found');
  const admins = await adminContacts([row.id]);
  return presentListed(row, admins.get(row.id));
}

/** Which status changes the platform can make from each status. */
const ALLOWED: Record<CompanyStatus, ChangeCompanyStatusBody['status'][]> = {
  PENDING_VERIFICATION: ['ACTIVE', 'REJECTED'],
  PENDING_APPROVAL: ['ACTIVE', 'REJECTED'],
  ACTIVE: ['SUSPENDED'],
  SUSPENDED: ['ACTIVE'],
  REJECTED: ['ACTIVE'],
};

export async function changeCompanyStatus(id: string, body: ChangeCompanyStatusBody, actor: Actor, meta: RequestMeta) {
  const company = await prisma.company.findUnique({ where: { id }, select: { id: true, name: true, status: true, approvedAt: true } });
  if (!company) throw ApiError.notFound('Company not found');
  if (!ALLOWED[company.status].includes(body.status)) {
    throw ApiError.unprocessable(`A ${company.status.toLowerCase().replace('_', ' ')} company cannot be changed to ${body.status.toLowerCase()}`);
  }

  const now = new Date();
  await prisma.$transaction(async (tx) => {
    await tx.company.update({
      where: { id },
      data: {
        status: body.status,
        statusReason: body.status === 'ACTIVE' ? null : (body.reason ?? null),
        ...(body.status === 'ACTIVE' && !company.approvedAt ? { approvedAt: now, approvedById: actor.id } : {}),
      },
    });
    if (body.status !== 'ACTIVE') {
      // Signed-in people of a suspended or rejected company lose access at once.
      await tx.user.updateMany({ where: { companyId: id }, data: { tokenVersion: { increment: 1 } } });
      await tx.refreshToken.updateMany({ where: { user: { companyId: id }, revokedAt: null }, data: { revokedAt: now } });
    }
  });

  await recordAudit({
    companyId: id,
    userId: actor.id,
    userEmail: actor.email,
    action: AuditAction.COMPANY_STATUS_CHANGE,
    entity: 'Company',
    entityId: id,
    meta,
    oldValue: { status: company.status },
    newValue: { status: body.status, reason: body.reason ?? null },
  });

  // Tell the company's administrators.
  const admins = await prisma.user.findMany({
    where: { companyId: id, role: 'SUPER_ADMIN' },
    select: { email: true, employee: { select: { firstName: true } } },
  });
  for (const admin of admins) {
    await queueEmail({
      companyId: null,
      to: admin.email,
      category: 'COMPANY_STATUS',
      email: companyStatusEmail({
        platformName: env.APP_NAME,
        companyName: company.name,
        name: admin.employee?.firstName ?? null,
        status: body.status,
        reason: body.reason,
        url: appUrl('/login'),
      }),
    });
  }

  return getCompanyForPlatform(id);
}
