import { AuditAction, type ChecklistKind, type ChecklistOwner, type Prisma } from '@prisma/client';
import { env } from '../../config/env';
import { logger } from '../../config/logger';
import { prisma } from '../../config/prisma';
import { hasPermission, PERMISSIONS } from '../../config/rbac';
import type { EmployeeScope } from '../../middleware/rbac.middleware';
import { recordAudit, type RequestMeta } from '../../services/audit.service';
import { ApiError } from '../../utils/ApiError';
import { addUtcDays, toDateInputValue, toUtcDate, zonedNow } from '../../utils/workdays';
import { returnAsset } from '../assets/assets.service';
import { encashmentAmount } from '../leave/leave.policy';
import { notifyEmployee, notifyRole } from '../notifications/notifications.service';
import type { ListChecklistsQuery, StartExitBody, UpdateTaskBody, UpdateTemplateBody } from './checklists.validator';

export interface Actor {
  id: string;
  email: string;
  role: string;
  employeeId: string | null;
}

const num = (value: Prisma.Decimal | number | null | undefined): number => (value === null || value === undefined ? 0 : Number(value));
const round2 = (value: number): number => Math.round(value * 100) / 100;
const officeToday = (): Date => toUtcDate(zonedNow(env.ATTENDANCE_TIMEZONE).date);
const isHr = (actor: Actor): boolean => hasPermission(actor.role, PERMISSIONS.CHECKLIST_MANAGE);

const EMPLOYEE_BRIEF = {
  id: true,
  employeeCode: true,
  firstName: true,
  lastName: true,
  managerId: true,
  joiningDate: true,
  exitDate: true,
  status: true,
  department: { select: { name: true } },
  designation: { select: { name: true } },
} as const;

/* ───────────────────────────── Templates ───────────────────────────── */

export async function listTemplates() {
  return prisma.checklistTemplate.findMany({
    orderBy: { kind: 'asc' },
    include: { items: { orderBy: { sortOrder: 'asc' } } },
  });
}

/** Replaces a template's steps. Checklists already started keep their own copy. */
export async function updateTemplate(id: string, body: UpdateTemplateBody, actor: Actor, meta: RequestMeta) {
  const template = await prisma.checklistTemplate.findUnique({ where: { id } });
  if (!template) throw ApiError.notFound('Template not found');

  const updated = await prisma.$transaction(async (tx) => {
    await tx.checklistTemplateItem.deleteMany({ where: { templateId: id } });
    await tx.checklistTemplateItem.createMany({
      data: body.items.map((item, index) => ({
        templateId: id,
        title: item.title,
        description: item.description || null,
        owner: item.owner,
        dueOffsetDays: item.dueOffsetDays,
        sortOrder: index + 1,
      })),
    });
    return tx.checklistTemplate.update({
      where: { id },
      data: { name: body.name },
      include: { items: { orderBy: { sortOrder: 'asc' } } },
    });
  });

  await recordAudit({
    userId: actor.id,
    userEmail: actor.email,
    action: AuditAction.SETTINGS_UPDATE,
    entity: 'ChecklistTemplate',
    entityId: id,
    meta,
    newValue: { kind: template.kind, items: body.items.length },
  });
  return updated;
}

/* ───────────────────────────── Starting checklists ───────────────────────────── */

async function templateItems(kind: ChecklistKind) {
  const template = await prisma.checklistTemplate.findUnique({
    where: { kind },
    include: { items: { orderBy: { sortOrder: 'asc' } } },
  });
  return template?.items ?? [];
}

async function assertNoneOpen(employeeId: string, kind: ChecklistKind) {
  const open = await prisma.employeeChecklist.findFirst({ where: { employeeId, kind, status: 'IN_PROGRESS' }, select: { id: true } });
  if (open) throw ApiError.conflict(`This employee already has ${kind === 'EXIT' ? 'an exit' : 'an onboarding'} checklist in progress`);
}

export async function startOnboarding(employeeId: string, actor: Actor | null) {
  const employee = await prisma.employee.findUnique({ where: { id: employeeId }, select: { id: true, joiningDate: true, managerId: true, firstName: true, lastName: true } });
  if (!employee) throw ApiError.notFound('Employee record not found');
  await assertNoneOpen(employeeId, 'ONBOARDING');

  const items = await templateItems('ONBOARDING');
  const checklist = await prisma.employeeChecklist.create({
    data: {
      employeeId,
      kind: 'ONBOARDING',
      startDate: employee.joiningDate,
      createdById: actor?.id ?? null,
      tasks: {
        create: items.map((item) => ({
          title: item.title,
          description: item.description,
          owner: item.owner,
          dueDate: addUtcDays(employee.joiningDate, item.dueOffsetDays),
          sortOrder: item.sortOrder,
        })),
      },
    },
    select: { id: true },
  });

  if (employee.managerId) {
    await notifyEmployee(employee.managerId, {
      type: 'INFO',
      title: `${employee.firstName} ${employee.lastName} is joining`,
      message: `Onboarding has started for ${toDateInputValue(employee.joiningDate)}. Some steps are for you.`,
      link: `/checklists/${checklist.id}`,
      entityType: 'EmployeeChecklist',
      entityId: checklist.id,
    });
  }
  return getChecklist(checklist.id, undefined, actor ?? undefined);
}

/**
 * Called after an employee is created (by hand or by import). Never throws:
 * creating the employee matters more than the checklist.
 */
export async function autoStartOnboarding(employeeId: string, actor: Actor | null): Promise<void> {
  try {
    if ((await templateItems('ONBOARDING')).length === 0) return;
    await startOnboarding(employeeId, actor);
  } catch (error) {
    logger.warn({ err: error instanceof Error ? error.message : error, employeeId }, 'Onboarding checklist not started');
  }
}

/**
 * Starts an exit: records the last working day, puts the employee on notice,
 * and creates the exit tasks plus one "return asset" task per asset they hold.
 */
export async function startExit(body: StartExitBody, actor: Actor, meta: RequestMeta) {
  const employee = await prisma.employee.findUnique({ where: { id: body.employeeId }, select: { ...EMPLOYEE_BRIEF, user: { select: { id: true } } } });
  if (!employee) throw ApiError.notFound('Employee record not found');
  if (employee.status === 'TERMINATED' || employee.status === 'RESIGNED') throw ApiError.unprocessable('This employee has already left');
  await assertNoneOpen(employee.id, 'EXIT');

  const lastDay = toUtcDate(body.lastWorkingDay);
  if (lastDay < employee.joiningDate) throw ApiError.unprocessable('The last working day cannot be before the joining date');

  const [items, assets] = await Promise.all([
    templateItems('EXIT'),
    prisma.assetAssignment.findMany({
      where: { employeeId: employee.id, returnedAt: null },
      select: { id: true, asset: { select: { name: true, assetTag: true } } },
    }),
  ]);

  const checklist = await prisma.$transaction(async (tx) => {
    await tx.employee.update({ where: { id: employee.id }, data: { exitDate: lastDay, status: 'ON_NOTICE' } });
    return tx.employeeChecklist.create({
      data: {
        employeeId: employee.id,
        kind: 'EXIT',
        startDate: lastDay,
        reason: body.reason || null,
        createdById: actor.id,
        tasks: {
          create: [
            ...items.map((item) => ({
              title: item.title,
              description: item.description,
              owner: item.owner,
              dueDate: addUtcDays(lastDay, item.dueOffsetDays),
              sortOrder: item.sortOrder,
            })),
            ...assets.map((assignment, index) => ({
              title: `Return ${assignment.asset.name} (${assignment.asset.assetTag})`,
              description: 'Completing this task checks the asset back in.',
              owner: 'IT' as const,
              dueDate: lastDay,
              sortOrder: 100 + index,
              assetAssignmentId: assignment.id,
            })),
          ],
        },
      },
      select: { id: true },
    });
  });

  await recordAudit({
    userId: actor.id,
    userEmail: actor.email,
    action: AuditAction.EMPLOYEE_STATUS_CHANGE,
    entity: 'Employee',
    entityId: employee.id,
    meta,
    oldValue: { status: employee.status, exitDate: employee.exitDate },
    newValue: { status: 'ON_NOTICE', exitDate: body.lastWorkingDay, checklistId: checklist.id },
  });

  const name = `${employee.firstName} ${employee.lastName}`;
  if (employee.managerId) {
    await notifyEmployee(employee.managerId, {
      type: 'INFO',
      title: `Exit started for ${name}`,
      message: `Last working day ${body.lastWorkingDay}. Some exit steps are for you.`,
      link: `/checklists/${checklist.id}`,
      entityType: 'EmployeeChecklist',
      entityId: checklist.id,
    });
  }
  await notifyRole(['FINANCE'], {
    type: 'INFO',
    title: `Final settlement due for ${name}`,
    message: `Last working day ${body.lastWorkingDay}.`,
    link: `/checklists/${checklist.id}`,
    entityType: 'EmployeeChecklist',
    entityId: checklist.id,
  });

  return getChecklist(checklist.id, undefined, actor);
}

export async function cancelChecklist(id: string, actor: Actor, meta: RequestMeta) {
  const checklist = await prisma.employeeChecklist.findUnique({ where: { id }, select: { id: true, kind: true, status: true, employeeId: true } });
  if (!checklist) throw ApiError.notFound('Checklist not found');
  if (checklist.status !== 'IN_PROGRESS') throw ApiError.conflict('Only a checklist in progress can be cancelled');

  await prisma.$transaction(async (tx) => {
    await tx.employeeChecklist.update({ where: { id }, data: { status: 'CANCELLED' } });
    // A withdrawn resignation puts the employee back to active.
    if (checklist.kind === 'EXIT') {
      await tx.employee.update({ where: { id: checklist.employeeId }, data: { exitDate: null, status: 'ACTIVE' } });
    }
  });
  await recordAudit({
    userId: actor.id,
    userEmail: actor.email,
    action: AuditAction.EMPLOYEE_UPDATE,
    entity: 'EmployeeChecklist',
    entityId: id,
    meta,
    newValue: { event: 'CHECKLIST_CANCELLED', kind: checklist.kind },
  });
  return getChecklist(id, undefined, actor);
}

/* ───────────────────────────── Reading ───────────────────────────── */

function progress(tasks: Array<{ status: string }>) {
  const done = tasks.filter((task) => task.status !== 'PENDING').length;
  return { done, total: tasks.length };
}

export async function listChecklists(query: ListChecklistsQuery, scope: EmployeeScope) {
  const where: Prisma.EmployeeChecklistWhereInput = {
    ...(query.kind ? { kind: query.kind } : {}),
    status: query.status ?? 'IN_PROGRESS',
    ...(scope.mode === 'all' ? {} : { employeeId: { in: scope.employeeIds ?? [] } }),
  };
  const rows = await prisma.employeeChecklist.findMany({
    where,
    orderBy: { startDate: 'asc' },
    take: 200,
    include: { employee: { select: EMPLOYEE_BRIEF }, tasks: { select: { status: true, dueDate: true } } },
  });
  const today = officeToday();
  return rows.map(({ tasks, ...row }) => ({
    ...row,
    startDate: toDateInputValue(row.startDate),
    progress: progress(tasks),
    overdue: tasks.filter((task) => task.status === 'PENDING' && task.dueDate && task.dueDate < today).length,
  }));
}

/** Settlement estimate for an exit: unpaid salary for the final month and encashable leave. */
async function settlementEstimate(employeeId: string, lastDay: Date) {
  const [structure, balances] = await Promise.all([
    prisma.salaryStructure.findFirst({
      where: { employeeId, isActive: true, effectiveFrom: { lte: lastDay } },
      orderBy: { effectiveFrom: 'desc' },
      select: { basicSalary: true, grossSalary: true },
    }),
    prisma.leaveBalance.findMany({
      where: { employeeId, year: lastDay.getUTCFullYear(), leaveType: { encashable: true } },
      select: { allocated: true, carriedForward: true, used: true, pending: true, leaveType: { select: { name: true } } },
    }),
  ]);
  if (!structure) return null;

  const daysInMonth = new Date(Date.UTC(lastDay.getUTCFullYear(), lastDay.getUTCMonth() + 1, 0)).getUTCDate();
  const daysWorked = lastDay.getUTCDate();
  const monthlyGross = num(structure.grossSalary);
  const salary = round2((monthlyGross * daysWorked) / daysInMonth);
  const leave = balances.map((balance) => {
    const days = Math.max(0, num(balance.allocated) + num(balance.carriedForward) - num(balance.used) - num(balance.pending));
    return { leaveType: balance.leaveType.name, days, amount: encashmentAmount(days, num(structure.basicSalary)) };
  });
  const leaveTotal = round2(leave.reduce((total, row) => total + row.amount, 0));
  return {
    finalMonth: { daysWorked, daysInMonth, monthlyGross, amount: salary },
    leave,
    total: round2(salary + leaveTotal),
    note: 'Estimate before deductions: final-month gross pro-rated by calendar days, plus unused encashable leave at basic ÷ 30 per day. Recoveries (notice shortfall, advances, unreturned assets) and tax are settled by Finance.',
  };
}

export async function getChecklist(id: string, scope?: EmployeeScope, actor?: Actor) {
  const checklist = await prisma.employeeChecklist.findUnique({
    where: { id },
    include: {
      employee: { select: EMPLOYEE_BRIEF },
      tasks: { orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }] },
    },
  });
  if (!checklist) throw ApiError.notFound('Checklist not found');
  if (scope && scope.mode !== 'all' && !scope.employeeIds?.includes(checklist.employeeId)) {
    throw ApiError.forbidden('You are not allowed to see this checklist');
  }

  const today = officeToday();
  const tasks = checklist.tasks.map((task) => ({
    ...task,
    dueDate: task.dueDate ? toDateInputValue(task.dueDate) : null,
    overdue: task.status === 'PENDING' && task.dueDate !== null && task.dueDate < today,
    canComplete: actor ? canAct(actor, task.owner, checklist.employee) : false,
  }));

  return {
    ...checklist,
    startDate: toDateInputValue(checklist.startDate),
    tasks,
    progress: progress(checklist.tasks),
    settlement: checklist.kind === 'EXIT' && actor && (isHr(actor) || hasPermission(actor.role, PERMISSIONS.PAYROLL_READ))
      ? await settlementEstimate(checklist.employeeId, checklist.startDate)
      : null,
  };
}

/* ───────────────────────────── Tasks ───────────────────────────── */

/** HR (and IT, handled by HR) can do anything; others only their own kind of task. */
function canAct(actor: Actor, owner: ChecklistOwner, employee: { id: string; managerId: string | null }): boolean {
  if (isHr(actor)) return true;
  if (owner === 'FINANCE') return hasPermission(actor.role, PERMISSIONS.PAYROLL_READ);
  if (owner === 'MANAGER') return actor.employeeId !== null && actor.employeeId === employee.managerId;
  if (owner === 'EMPLOYEE') return actor.employeeId === employee.id;
  return false;
}

/** Pending tasks this person can complete, across every checklist in progress. */
export async function myTasks(actor: Actor) {
  const owners: Prisma.ChecklistTaskWhereInput[] = [];
  if (isHr(actor)) owners.push({ owner: { in: ['HR', 'IT'] } });
  if (hasPermission(actor.role, PERMISSIONS.PAYROLL_READ)) owners.push({ owner: 'FINANCE' });
  if (actor.employeeId) {
    owners.push({ owner: 'MANAGER', checklist: { employee: { managerId: actor.employeeId } } });
    owners.push({ owner: 'EMPLOYEE', checklist: { employeeId: actor.employeeId } });
  }
  if (owners.length === 0) return [];

  const today = officeToday();
  const tasks = await prisma.checklistTask.findMany({
    where: { status: 'PENDING', checklist: { status: 'IN_PROGRESS' }, OR: owners },
    orderBy: [{ dueDate: 'asc' }, { sortOrder: 'asc' }],
    take: 100,
    include: { checklist: { select: { id: true, kind: true, startDate: true, employee: { select: EMPLOYEE_BRIEF } } } },
  });
  return tasks.map((task) => ({
    ...task,
    dueDate: task.dueDate ? toDateInputValue(task.dueDate) : null,
    overdue: task.dueDate !== null && task.dueDate < today,
    checklist: { ...task.checklist, startDate: toDateInputValue(task.checklist.startDate) },
  }));
}

export async function updateTask(taskId: string, body: UpdateTaskBody, actor: Actor, meta: RequestMeta) {
  const task = await prisma.checklistTask.findUnique({
    where: { id: taskId },
    include: { checklist: { select: { id: true, kind: true, status: true, employee: { select: EMPLOYEE_BRIEF } } } },
  });
  if (!task) throw ApiError.notFound('Task not found');
  if (task.checklist.status !== 'IN_PROGRESS') throw ApiError.conflict('This checklist is no longer in progress');
  if (!canAct(actor, task.owner, task.checklist.employee)) throw ApiError.forbidden('This task is for someone else');
  if (body.status === 'SKIPPED' && !isHr(actor)) throw ApiError.forbidden('Only HR can mark a task as not needed');

  // Returning an asset through its exit task checks it back in.
  if (body.status === 'DONE' && task.assetAssignmentId) {
    const assignment = await prisma.assetAssignment.findUnique({ where: { id: task.assetAssignmentId }, select: { assetId: true, returnedAt: true } });
    if (assignment && !assignment.returnedAt) {
      if (!hasPermission(actor.role, PERMISSIONS.ASSET_MANAGE)) throw ApiError.forbidden('Only someone who manages assets can check this asset in');
      await returnAsset(assignment.assetId, { status: 'AVAILABLE', returnCondition: body.note ?? undefined }, actor, meta);
    }
  }

  await prisma.checklistTask.update({
    where: { id: taskId },
    data: {
      status: body.status,
      note: body.note ?? task.note,
      completedById: body.status === 'PENDING' ? null : actor.id,
      completedAt: body.status === 'PENDING' ? null : new Date(),
    },
  });

  // Finishing the last task completes the checklist.
  const remaining = await prisma.checklistTask.count({ where: { checklistId: task.checklist.id, status: 'PENDING' } });
  if (remaining === 0) {
    await prisma.employeeChecklist.update({ where: { id: task.checklist.id }, data: { status: 'COMPLETED', completedAt: new Date() } });
    const employee = task.checklist.employee;
    await notifyRole(['HR_ADMIN'], {
      type: 'SUCCESS',
      title: `${task.checklist.kind === 'EXIT' ? 'Exit' : 'Onboarding'} complete: ${employee.firstName} ${employee.lastName}`,
      message: task.checklist.kind === 'EXIT' ? 'Every exit step is done. Mark the employee as resigned when they leave.' : 'Every onboarding step is done.',
      link: `/checklists/${task.checklist.id}`,
      entityType: 'EmployeeChecklist',
      entityId: task.checklist.id,
    });
  }

  return getChecklist(task.checklist.id, undefined, actor);
}
