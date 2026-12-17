import { AuditAction, type Prisma } from '@prisma/client';
import { prisma } from '../../config/prisma';
import { recordAudit, type RequestMeta } from '../../services/audit.service';
import { ApiError } from '../../utils/ApiError';
import { buildPaginationMeta } from '../../utils/apiResponse';
import { toDateInputValue, toUtcDate } from '../../utils/workdays';
import type {
  CreateProjectBody,
  ListProjectsQuery,
  RemoveMembersBody,
  UpdateProjectBody,
  UpsertMembersBody,
} from './projects.validator';

const PERSON_SELECT = { id: true, employeeCode: true, firstName: true, lastName: true } as const;

const PROJECT_SELECT = {
  id: true,
  code: true,
  name: true,
  clientName: true,
  description: true,
  defaultBillingType: true,
  status: true,
  startDate: true,
  endDate: true,
  createdAt: true,
  updatedAt: true,
  department: { select: { id: true, name: true, code: true } },
  manager: { select: PERSON_SELECT },
  _count: { select: { members: true } },
} as const;

const MEMBER_SELECT = {
  id: true,
  role: true,
  allocationPercent: true,
  startDate: true,
  endDate: true,
  employee: {
    select: {
      ...PERSON_SELECT,
      status: true,
      department: { select: { id: true, name: true } },
      designation: { select: { id: true, name: true } },
    },
  },
} as const;

const SORTABLE_FIELDS = new Set(['code', 'name', 'status', 'createdAt']);

interface Actor {
  id: string;
  email: string;
}

const dateOrNull = (value: string | null | undefined): Date | null | undefined =>
  value === undefined ? undefined : value === null ? null : toUtcDate(value);

const isoOrNull = (value: Date | null): string | null => (value ? toDateInputValue(value) : null);

export async function listProjects(query: ListProjectsQuery) {
  const { page, limit, search, sortBy, sortOrder, departmentId, managerId, status } = query;

  const where: Prisma.ProjectWhereInput = {
    ...(departmentId ? { departmentId } : {}),
    ...(managerId ? { managerId } : {}),
    ...(status ? { status } : {}),
    ...(search
      ? {
          OR: [
            { code: { contains: search, mode: 'insensitive' } },
            { name: { contains: search, mode: 'insensitive' } },
            { clientName: { contains: search, mode: 'insensitive' } },
          ],
        }
      : {}),
  };

  const orderBy: Prisma.ProjectOrderByWithRelationInput = SORTABLE_FIELDS.has(sortBy ?? '')
    ? { [sortBy as string]: sortOrder }
    : { code: 'asc' };

  const [items, total] = await Promise.all([
    prisma.project.findMany({ where, select: PROJECT_SELECT, orderBy, skip: (page - 1) * limit, take: limit }),
    prisma.project.count({ where }),
  ]);

  return { items, meta: buildPaginationMeta(page, limit, total) };
}

export async function getProjectById(id: string) {
  const project = await prisma.project.findUnique({
    where: { id },
    select: {
      ...PROJECT_SELECT,
      members: { select: MEMBER_SELECT, orderBy: { employee: { firstName: 'asc' } } },
    },
  });
  if (!project) throw ApiError.notFound('Project not found');
  return project;
}

async function assertDepartment(departmentId: string): Promise<void> {
  const department = await prisma.department.findUnique({ where: { id: departmentId }, select: { isActive: true } });
  if (!department) throw ApiError.badRequest('Department not found', [{ field: 'departmentId', message: 'Department not found' }]);
  if (!department.isActive) {
    throw ApiError.unprocessable('This department is inactive', [{ field: 'departmentId', message: 'Department is inactive' }]);
  }
}

async function assertManager(managerId: string): Promise<void> {
  const manager = await prisma.employee.findUnique({ where: { id: managerId }, select: { status: true } });
  if (!manager) throw ApiError.badRequest('Project manager not found', [{ field: 'managerId', message: 'Employee not found' }]);
  if (manager.status === 'TERMINATED' || manager.status === 'RESIGNED') {
    throw ApiError.unprocessable('The project manager must be a current employee', [
      { field: 'managerId', message: 'Employee is no longer active' },
    ]);
  }
}

async function assertCodeFree(code: string, exceptId?: string): Promise<void> {
  const clash = await prisma.project.findFirst({
    where: { code, ...(exceptId ? { id: { not: exceptId } } : {}) },
    select: { id: true },
  });
  if (clash) throw ApiError.conflict('A project with this code already exists', [{ field: 'code', message: 'Code is taken' }]);
}

export async function createProject(payload: CreateProjectBody, actor: Actor, meta: RequestMeta) {
  await Promise.all([assertCodeFree(payload.code), assertDepartment(payload.departmentId), assertManager(payload.managerId)]);

  const project = await prisma.project.create({
    data: {
      code: payload.code,
      name: payload.name,
      departmentId: payload.departmentId,
      managerId: payload.managerId,
      clientName: payload.clientName || null,
      description: payload.description || null,
      defaultBillingType: payload.defaultBillingType,
      status: payload.status,
      startDate: dateOrNull(payload.startDate) ?? null,
      endDate: dateOrNull(payload.endDate) ?? null,
    },
    select: PROJECT_SELECT,
  });

  await recordAudit({
    userId: actor.id,
    userEmail: actor.email,
    action: AuditAction.PROJECT_CREATE,
    entity: 'Project',
    entityId: project.id,
    meta,
    newValue: { code: project.code, name: project.name, departmentId: payload.departmentId, managerId: payload.managerId },
  });

  return project;
}

export async function updateProject(id: string, payload: UpdateProjectBody, actor: Actor, meta: RequestMeta) {
  const existing = await prisma.project.findUnique({
    where: { id },
    select: { id: true, code: true, name: true, departmentId: true, managerId: true, status: true, startDate: true, endDate: true },
  });
  if (!existing) throw ApiError.notFound('Project not found');

  const startDate = payload.startDate === undefined ? isoOrNull(existing.startDate) : payload.startDate;
  const endDate = payload.endDate === undefined ? isoOrNull(existing.endDate) : payload.endDate;
  if (startDate && endDate && startDate > endDate) {
    throw ApiError.badRequest('The end date must be on or after the start date', [
      { field: 'endDate', message: 'Must be on or after the start date' },
    ]);
  }

  await Promise.all([
    payload.code && payload.code !== existing.code ? assertCodeFree(payload.code, id) : undefined,
    payload.departmentId && payload.departmentId !== existing.departmentId ? assertDepartment(payload.departmentId) : undefined,
    payload.managerId && payload.managerId !== existing.managerId ? assertManager(payload.managerId) : undefined,
  ]);

  const project = await prisma.project.update({
    where: { id },
    data: {
      code: payload.code,
      name: payload.name,
      departmentId: payload.departmentId,
      managerId: payload.managerId,
      clientName: payload.clientName === undefined ? undefined : payload.clientName || null,
      description: payload.description === undefined ? undefined : payload.description || null,
      defaultBillingType: payload.defaultBillingType,
      status: payload.status,
      startDate: dateOrNull(payload.startDate),
      endDate: dateOrNull(payload.endDate),
    },
    select: PROJECT_SELECT,
  });

  await recordAudit({
    userId: actor.id,
    userEmail: actor.email,
    action: AuditAction.PROJECT_UPDATE,
    entity: 'Project',
    entityId: id,
    meta,
    oldValue: { code: existing.code, name: existing.name, departmentId: existing.departmentId, managerId: existing.managerId, status: existing.status },
    newValue: JSON.parse(JSON.stringify(payload)) as Prisma.InputJsonValue,
  });

  return project;
}

export async function deleteProject(id: string, actor: Actor, meta: RequestMeta) {
  const project = await prisma.project.findUnique({
    where: { id },
    select: { id: true, code: true, name: true, _count: { select: { entries: true } } },
  });
  if (!project) throw ApiError.notFound('Project not found');

  if (project._count.entries > 0) {
    throw ApiError.conflict('Time has been logged to this project. Archive it instead of deleting it.');
  }

  await prisma.project.delete({ where: { id } });

  await recordAudit({
    userId: actor.id,
    userEmail: actor.email,
    action: AuditAction.PROJECT_DELETE,
    entity: 'Project',
    entityId: id,
    meta,
    oldValue: { code: project.code, name: project.name },
  });

  return { id };
}

export async function upsertMembers(projectId: string, payload: UpsertMembersBody, actor: Actor, meta: RequestMeta) {
  const project = await prisma.project.findUnique({ where: { id: projectId }, select: { id: true } });
  if (!project) throw ApiError.notFound('Project not found');

  const employeeIds = [...new Set(payload.members.map((member) => member.employeeId))];
  if (employeeIds.length !== payload.members.length) {
    throw ApiError.badRequest('Each employee can be listed only once');
  }

  const employees = await prisma.employee.findMany({
    where: { id: { in: employeeIds } },
    select: { id: true, status: true },
  });
  const found = new Map(employees.map((employee) => [employee.id, employee]));
  const missing = employeeIds.filter((id) => !found.has(id));
  if (missing.length > 0) throw ApiError.badRequest(`Employee not found: ${missing.join(', ')}`);
  const inactive = employees.filter((employee) => employee.status === 'TERMINATED' || employee.status === 'RESIGNED');
  if (inactive.length > 0) throw ApiError.unprocessable('Only current employees can be added to a project');

  await prisma.$transaction(
    payload.members.map((member) => {
      const fields = {
        role: member.role === undefined ? undefined : member.role || null,
        allocationPercent: member.allocationPercent,
        startDate: dateOrNull(member.startDate),
        endDate: dateOrNull(member.endDate),
      };
      return prisma.projectMember.upsert({
        where: { projectId_employeeId: { projectId, employeeId: member.employeeId } },
        create: {
          projectId,
          employeeId: member.employeeId,
          role: fields.role ?? null,
          allocationPercent: fields.allocationPercent ?? null,
          startDate: fields.startDate ?? null,
          endDate: fields.endDate ?? null,
        },
        update: fields,
      });
    }),
  );

  await recordAudit({
    userId: actor.id,
    userEmail: actor.email,
    action: AuditAction.PROJECT_MEMBERS_UPDATE,
    entity: 'Project',
    entityId: projectId,
    meta,
    newValue: { added: employeeIds },
  });

  return getProjectById(projectId);
}

export async function removeMembers(projectId: string, payload: RemoveMembersBody, actor: Actor, meta: RequestMeta) {
  const project = await prisma.project.findUnique({ where: { id: projectId }, select: { id: true } });
  if (!project) throw ApiError.notFound('Project not found');

  // Time already logged stays on the project; the person just can't log more.
  const result = await prisma.projectMember.deleteMany({
    where: { projectId, employeeId: { in: payload.employeeIds } },
  });

  await recordAudit({
    userId: actor.id,
    userEmail: actor.email,
    action: AuditAction.PROJECT_MEMBERS_UPDATE,
    entity: 'Project',
    entityId: projectId,
    meta,
    newValue: { removed: payload.employeeIds, count: result.count },
  });

  return getProjectById(projectId);
}

/**
 * The projects an employee can log time to (active projects they are a member
 * of) and the projects they manage (for the approvals queue).
 */
export async function myProjects(employeeId: string | null) {
  if (!employeeId) return { member: [], managed: [] };

  const [memberships, managed] = await Promise.all([
    prisma.projectMember.findMany({
      where: { employeeId, project: { status: 'ACTIVE' } },
      select: {
        role: true,
        startDate: true,
        endDate: true,
        project: {
          select: {
            id: true,
            code: true,
            name: true,
            clientName: true,
            defaultBillingType: true,
            startDate: true,
            endDate: true,
            department: { select: { id: true, name: true, code: true } },
            manager: { select: PERSON_SELECT },
          },
        },
      },
      orderBy: { project: { code: 'asc' } },
    }),
    prisma.project.findMany({
      where: { managerId: employeeId, status: { not: 'ARCHIVED' } },
      select: { id: true, code: true, name: true, status: true, department: { select: { id: true, name: true } } },
      orderBy: { code: 'asc' },
    }),
  ]);

  return {
    member: memberships.map((membership) => ({
      ...membership.project,
      membership: { role: membership.role, startDate: membership.startDate, endDate: membership.endDate },
    })),
    managed,
  };
}
