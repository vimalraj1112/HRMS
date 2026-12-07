import { randomBytes } from 'node:crypto';
import { AuditAction, type Prisma } from '@prisma/client';
import { prisma } from '../../config/prisma';
import { hasPermission, PERMISSIONS } from '../../config/rbac';
import { currentCompanyId, runAsSystem, runWithCompany } from '../../config/tenancy';
import { recordAudit, type RequestMeta } from '../../services/audit.service';
import { ApiError } from '../../utils/ApiError';
import { buildPaginationMeta } from '../../utils/apiResponse';
import { hashPassword } from '../../utils/password';
import { sha256 } from '../../utils/secrets';
import { autoStartOnboarding } from '../checklists/checklists.service';
import { companyName, queueEmail } from '../email/email.service';
import { appUrl, invitationEmail } from '../email/email.templates';
import { nextEmployeeCode } from '../employees/employees.service';
import type { AcceptInvitationBody, CreateInvitationBody, ListInvitationsQuery } from './invitations.validator';

export interface Actor {
  id: string;
  email: string;
  role: string;
}

const INVITE_TTL_DAYS = 7;

const INVITATION_SELECT = {
  id: true,
  email: true,
  firstName: true,
  lastName: true,
  role: true,
  status: true,
  expiresAt: true,
  acceptedAt: true,
  createdAt: true,
  invitedById: true,
} satisfies Prisma.CompanyInvitationSelect;

type InvitationRow = Prisma.CompanyInvitationGetPayload<{ select: typeof INVITATION_SELECT }>;

const present = (row: InvitationRow) => ({ ...row, isExpired: row.status === 'PENDING' && row.expiresAt.getTime() < Date.now() });

/** Only administrators who manage accounts may invite someone with more than employee access. */
function assertMayGrant(actor: Actor, role: string): void {
  if (role !== 'EMPLOYEE' && !hasPermission(actor.role, PERMISSIONS.USER_MANAGE)) {
    throw ApiError.forbidden('Only administrators who manage accounts can invite someone with this role');
  }
}

/** Issues a fresh link (older links for the invitation stop working) and emails it. */
async function issueLink(invitationId: string, actor: Actor) {
  const token = randomBytes(32).toString('base64url');
  const expiresAt = new Date(Date.now() + INVITE_TTL_DAYS * 24 * 3_600_000);
  const invitation = await prisma.companyInvitation.update({
    where: { id: invitationId },
    data: { tokenHash: sha256(token), expiresAt, status: 'PENDING' },
    select: INVITATION_SELECT,
  });

  const url = appUrl(`/accept-invite?token=${encodeURIComponent(token)}`);
  const inviter = await prisma.user.findUnique({
    where: { id: actor.id },
    select: { employee: { select: { firstName: true, lastName: true } } },
  });
  const emailSent = await queueEmail({
    to: invitation.email,
    toName: `${invitation.firstName} ${invitation.lastName}`,
    category: 'INVITATION',
    email: invitationEmail({
      companyName: await companyName(),
      name: invitation.firstName,
      invitedBy: inviter?.employee ? `${inviter.employee.firstName} ${inviter.employee.lastName}` : null,
      url,
      days: INVITE_TTL_DAYS,
    }),
  });

  // Without email the admin shares the link themselves, so it is returned once, to them only.
  return { invitation: present(invitation), emailSent, inviteUrl: emailSent ? null : url };
}

/* ───────────────────────────── Company admins ───────────────────────────── */

export async function createInvitation(body: CreateInvitationBody, actor: Actor, meta: RequestMeta) {
  assertMayGrant(actor, body.role);

  // Sign-in emails are unique across the platform: one email belongs to one company.
  const existingUser = await runAsSystem(() => prisma.user.findUnique({ where: { email: body.email }, select: { id: true } }));
  if (existingUser) throw ApiError.conflict('This email address already has an account');

  await prisma.companyInvitation.updateMany({ where: { email: body.email, status: 'PENDING' }, data: { status: 'REVOKED' } });

  const created = await prisma.companyInvitation.create({
    data: {
      companyId: currentCompanyId(),
      email: body.email,
      firstName: body.firstName,
      lastName: body.lastName,
      role: body.role,
      tokenHash: sha256(randomBytes(32).toString('base64url')), // replaced by issueLink
      expiresAt: new Date(),
      invitedById: actor.id,
    },
    select: { id: true },
  });

  const result = await issueLink(created.id, actor);
  await recordAudit({
    userId: actor.id,
    userEmail: actor.email,
    action: AuditAction.INVITATION_CREATE,
    entity: 'CompanyInvitation',
    entityId: created.id,
    meta,
    newValue: { email: body.email, role: body.role, emailSent: result.emailSent },
  });
  return result;
}

export async function listInvitations(query: ListInvitationsQuery) {
  const where: Prisma.CompanyInvitationWhereInput = {
    ...(query.status ? { status: query.status } : {}),
    ...(query.search
      ? {
          OR: [
            { email: { contains: query.search, mode: 'insensitive' } },
            { firstName: { contains: query.search, mode: 'insensitive' } },
            { lastName: { contains: query.search, mode: 'insensitive' } },
          ],
        }
      : {}),
  };
  const [rows, total] = await Promise.all([
    prisma.companyInvitation.findMany({
      where,
      select: INVITATION_SELECT,
      orderBy: { createdAt: query.sortOrder },
      skip: (query.page - 1) * query.limit,
      take: query.limit,
    }),
    prisma.companyInvitation.count({ where }),
  ]);
  return { items: rows.map(present), meta: buildPaginationMeta(query.page, query.limit, total) };
}

async function findOwn(id: string) {
  const invitation = await prisma.companyInvitation.findUnique({ where: { id }, select: INVITATION_SELECT });
  if (!invitation) throw ApiError.notFound('Invitation not found');
  return invitation;
}

export async function resendInvitation(id: string, actor: Actor, meta: RequestMeta) {
  const invitation = await findOwn(id);
  if (invitation.status === 'ACCEPTED') throw ApiError.conflict('This invitation has already been accepted');
  assertMayGrant(actor, invitation.role);
  const result = await issueLink(id, actor);
  await recordAudit({ userId: actor.id, userEmail: actor.email, action: AuditAction.INVITATION_CREATE, entity: 'CompanyInvitation', entityId: id, meta, newValue: { resent: true } });
  return result;
}

export async function revokeInvitation(id: string, actor: Actor, meta: RequestMeta) {
  const invitation = await findOwn(id);
  if (invitation.status !== 'PENDING') throw ApiError.conflict('Only pending invitations can be revoked');
  const updated = await prisma.companyInvitation.update({ where: { id }, data: { status: 'REVOKED' }, select: INVITATION_SELECT });
  await recordAudit({ userId: actor.id, userEmail: actor.email, action: AuditAction.INVITATION_REVOKE, entity: 'CompanyInvitation', entityId: id, meta });
  return present(updated);
}

/* ───────────────────────────── The invited person (public) ───────────────────────────── */

async function findUsable(token: string) {
  const invitation = await prisma.companyInvitation.findUnique({
    where: { tokenHash: sha256(token) },
    select: { ...INVITATION_SELECT, companyId: true, company: { select: { name: true, status: true } } },
  });
  if (!invitation || invitation.status !== 'PENDING' || invitation.expiresAt.getTime() < Date.now()) {
    throw ApiError.unprocessable('This invitation is invalid or has expired. Ask your HR team to send a new one.');
  }
  if (invitation.company.status !== 'ACTIVE') {
    throw ApiError.unprocessable('This company is not active, so the invitation cannot be accepted right now.');
  }
  return invitation;
}

/** What the accept page shows before the person chooses a password. */
export async function previewInvitation(token: string) {
  return runAsSystem(async () => {
    const invitation = await findUsable(token);
    return {
      companyName: invitation.company.name,
      email: invitation.email,
      firstName: invitation.firstName,
      lastName: invitation.lastName,
      role: invitation.role,
      expiresAt: invitation.expiresAt,
    };
  });
}

/**
 * Activates the account in the inviting company only. The company comes from
 * the invitation record, never from the request.
 */
export async function acceptInvitation(body: AcceptInvitationBody, meta: RequestMeta) {
  const invitation = await runAsSystem(() => findUsable(body.token));
  const passwordHash = await hashPassword(body.password);

  return runWithCompany(invitation.companyId, async () => {
    if (await runAsSystem(() => prisma.user.findUnique({ where: { email: invitation.email }, select: { id: true } }))) {
      throw ApiError.conflict('This email address already has an account. Sign in instead.');
    }

    const existingEmployee = await prisma.employee.findFirst({
      where: { email: invitation.email },
      select: { id: true, user: { select: { id: true } } },
    });
    if (existingEmployee?.user) throw ApiError.conflict('This employee already has an account. Sign in instead.');
    const employeeCode = existingEmployee ? null : await nextEmployeeCode();
    const today = new Date();
    const joiningDate = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate()));

    const { employeeId, userId, created } = await prisma.$transaction(async (tx) => {
      // Claim the invitation first so the same link cannot be used twice at once.
      const claimed = await tx.companyInvitation.updateMany({
        where: { id: invitation.id, status: 'PENDING' },
        data: { status: 'ACCEPTED', acceptedAt: new Date() },
      });
      if (claimed.count !== 1) throw ApiError.conflict('This invitation has already been used');

      const employee =
        existingEmployee ??
        (await tx.employee.create({
          data: {
            employeeCode: employeeCode ?? '',
            firstName: invitation.firstName,
            lastName: invitation.lastName,
            email: invitation.email,
            joiningDate,
          },
          select: { id: true },
        }));
      const user = await tx.user.create({
        data: {
          email: invitation.email,
          passwordHash,
          role: invitation.role,
          employeeId: employee.id,
          passwordChangedAt: new Date(),
        },
        select: { id: true },
      });
      return { employeeId: employee.id, userId: user.id, created: !existingEmployee };
    });

    if (created) await autoStartOnboarding(employeeId, null);

    await recordAudit({
      userId,
      userEmail: invitation.email,
      action: AuditAction.INVITATION_ACCEPT,
      entity: 'CompanyInvitation',
      entityId: invitation.id,
      meta,
      newValue: { role: invitation.role, employeeCreated: created },
    });

    return { email: invitation.email, companyName: invitation.company.name };
  });
}
