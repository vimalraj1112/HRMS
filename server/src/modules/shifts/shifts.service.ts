import { AuditAction, type Prisma, type Shift } from '@prisma/client';
import { env } from '../../config/env';
import { prisma } from '../../config/prisma';
import type { EmployeeScope } from '../../middleware/rbac.middleware';
import { recordAudit, type RequestMeta } from '../../services/audit.service';
import { ApiError } from '../../utils/ApiError';
import { buildPaginationMeta } from '../../utils/apiResponse';
import { addUtcDays, toDateInputValue, toUtcDate, zonedNow } from '../../utils/workdays';
import { crossesMidnight, expectedWorkMinutes, FALLBACK_SHIFT, lateAfter, type ShiftRules } from './shift.rules';
import type { AssignShiftBody, CreateShiftBody, RosterQuery, UpdateShiftBody } from './shifts.validator';

export interface Actor {
  id: string;
  email: string;
}

/** Today in the office time zone, as a UTC date. */
const officeToday = (): Date => toUtcDate(zonedNow(env.ATTENDANCE_TIMEZONE).date);

export function toRules(shift: Shift): ShiftRules {
  return {
    id: shift.id,
    name: shift.name,
    code: shift.code,
    startTime: shift.startTime,
    endTime: shift.endTime,
    breakMinutes: shift.breakMinutes,
    graceMinutes: shift.graceMinutes,
    halfDayMinutes: shift.halfDayMinutes,
    weeklyOffDays: shift.weeklyOffDays,
  };
}

/** What the UI shows for a shift: the stored fields plus the derived timings. */
function present(shift: Shift, assignedCount?: number) {
  return {
    ...shift,
    lateAfter: lateAfter(shift),
    expectedWorkMinutes: expectedWorkMinutes(shift),
    overnight: crossesMidnight(shift),
    ...(assignedCount === undefined ? {} : { assignedCount }),
  };
}

/* ───────────────────────────── Resolving the shift for a day ───────────────────────────── */

async function defaultShift(): Promise<ShiftRules> {
  const shift =
    (await prisma.shift.findFirst({ where: { isDefault: true, isActive: true } })) ??
    (await prisma.shift.findFirst({ where: { isActive: true }, orderBy: { createdAt: 'asc' } }));
  return shift ? toRules(shift) : FALLBACK_SHIFT;
}

/** The shift an employee works on a date: their assignment covering it, otherwise the default shift. */
export async function resolveShift(employeeId: string, date: Date): Promise<ShiftRules> {
  const assignment = await prisma.shiftAssignment.findFirst({
    where: { employeeId, effectiveFrom: { lte: date }, OR: [{ effectiveTo: null }, { effectiveTo: { gte: date } }] },
    orderBy: { effectiveFrom: 'desc' },
    include: { shift: true },
  });
  return assignment ? toRules(assignment.shift) : defaultShift();
}

export type ShiftResolver = (employeeId: string, date: Date) => ShiftRules;

/**
 * Loads every assignment overlapping a date range once and answers
 * "which shift on this day?" from memory. Used by payroll and payslips.
 */
export async function loadShiftResolver(employeeIds: string[], start: Date, end: Date): Promise<ShiftResolver> {
  const [fallback, assignments] = await Promise.all([
    defaultShift(),
    prisma.shiftAssignment.findMany({
      where: {
        employeeId: { in: employeeIds },
        effectiveFrom: { lte: end },
        OR: [{ effectiveTo: null }, { effectiveTo: { gte: start } }],
      },
      include: { shift: true },
      orderBy: { effectiveFrom: 'desc' },
    }),
  ]);

  const byEmployee = new Map<string, Array<{ from: number; to: number; rules: ShiftRules }>>();
  for (const assignment of assignments) {
    const list = byEmployee.get(assignment.employeeId) ?? [];
    list.push({
      from: assignment.effectiveFrom.getTime(),
      to: assignment.effectiveTo ? assignment.effectiveTo.getTime() : Number.POSITIVE_INFINITY,
      rules: toRules(assignment.shift),
    });
    byEmployee.set(assignment.employeeId, list);
  }

  return (employeeId, date) => {
    const time = date.getTime();
    const match = byEmployee.get(employeeId)?.find((entry) => entry.from <= time && time <= entry.to);
    return match?.rules ?? fallback;
  };
}

/* ───────────────────────────── Shift CRUD ───────────────────────────── */

async function currentAssignmentCounts(): Promise<Map<string, number>> {
  const today = officeToday();
  const rows = await prisma.shiftAssignment.groupBy({
    by: ['shiftId'],
    where: { effectiveFrom: { lte: today }, OR: [{ effectiveTo: null }, { effectiveTo: { gte: today } }] },
    _count: { _all: true },
  });
  return new Map(rows.map((row) => [row.shiftId, row._count._all]));
}

export async function listShifts(includeInactive: boolean) {
  const [shifts, counts, activeEmployees, assignedNow] = await Promise.all([
    prisma.shift.findMany({
      where: includeInactive ? {} : { isActive: true },
      orderBy: [{ isDefault: 'desc' }, { startTime: 'asc' }, { name: 'asc' }],
    }),
    currentAssignmentCounts(),
    prisma.employee.count({ where: { status: { not: 'TERMINATED' } } }),
    prisma.shiftAssignment.count({
      where: {
        effectiveFrom: { lte: officeToday() },
        OR: [{ effectiveTo: null }, { effectiveTo: { gte: officeToday() } }],
        employee: { status: { not: 'TERMINATED' } },
      },
    }),
  ]);

  // Employees without an assignment work the default shift, so it is credited with them.
  const unassigned = Math.max(0, activeEmployees - assignedNow);
  return shifts.map((shift) => present(shift, (counts.get(shift.id) ?? 0) + (shift.isDefault ? unassigned : 0)));
}

async function assertUnique(body: { name?: string; code?: string }, exceptId?: string) {
  if (!body.name && !body.code) return;
  const clash = await prisma.shift.findFirst({
    where: {
      OR: [...(body.name ? [{ name: { equals: body.name, mode: 'insensitive' as const } }] : []), ...(body.code ? [{ code: body.code }] : [])],
      ...(exceptId ? { id: { not: exceptId } } : {}),
    },
    select: { name: true, code: true },
  });
  if (clash) throw ApiError.conflict(clash.code === body.code ? `Code ${body.code} is already used` : `A shift named ${body.name} already exists`);
}

export async function createShift(body: CreateShiftBody, actor: Actor, meta: RequestMeta) {
  await assertUnique(body);
  const isFirst = (await prisma.shift.count()) === 0;
  const makeDefault = body.isDefault || isFirst;

  const shift = await prisma.$transaction(async (tx) => {
    if (makeDefault) await tx.shift.updateMany({ where: { isDefault: true }, data: { isDefault: false } });
    return tx.shift.create({ data: { ...body, isDefault: makeDefault, isActive: true } });
  });

  await recordAudit({
    userId: actor.id,
    userEmail: actor.email,
    action: AuditAction.SETTINGS_UPDATE,
    entity: 'Shift',
    entityId: shift.id,
    meta,
    newValue: { event: 'SHIFT_CREATE', name: shift.name, startTime: shift.startTime, endTime: shift.endTime },
  });

  return present(shift);
}

export async function updateShift(id: string, body: UpdateShiftBody, actor: Actor, meta: RequestMeta) {
  const existing = await prisma.shift.findUnique({ where: { id } });
  if (!existing) throw ApiError.notFound('Shift not found');
  await assertUnique({ name: body.name, code: body.code }, id);

  if (body.isActive === false && existing.isDefault && body.isDefault !== false) {
    throw ApiError.unprocessable('Choose another default shift before deactivating this one');
  }
  if (body.isDefault === false && existing.isDefault) {
    throw ApiError.unprocessable('Make another shift the default instead');
  }

  const shift = await prisma.$transaction(async (tx) => {
    if (body.isDefault && !existing.isDefault) {
      await tx.shift.updateMany({ where: { isDefault: true }, data: { isDefault: false } });
    }
    return tx.shift.update({ where: { id }, data: { ...body, ...(body.isDefault ? { isActive: true } : {}) } });
  });

  const changed = (Object.keys(body) as Array<keyof UpdateShiftBody>).filter(
    (key) => JSON.stringify(body[key]) !== JSON.stringify(existing[key]),
  );
  await recordAudit({
    userId: actor.id,
    userEmail: actor.email,
    action: AuditAction.SETTINGS_UPDATE,
    entity: 'Shift',
    entityId: id,
    meta,
    newValue: { event: 'SHIFT_UPDATE', name: shift.name, changed },
  });

  return present(shift);
}

/** A shift that was ever used is kept for history and can only be deactivated. */
export async function deleteShift(id: string, actor: Actor, meta: RequestMeta) {
  const shift = await prisma.shift.findUnique({ where: { id } });
  if (!shift) throw ApiError.notFound('Shift not found');
  if (shift.isDefault) throw ApiError.unprocessable('The default shift cannot be removed');

  const [assignments, attendance] = await Promise.all([
    prisma.shiftAssignment.count({ where: { shiftId: id } }),
    prisma.attendance.count({ where: { shiftId: id } }),
  ]);
  if (assignments > 0 || attendance > 0) {
    throw ApiError.conflict('This shift has been used, so it can only be deactivated');
  }

  await prisma.shift.delete({ where: { id } });
  await recordAudit({
    userId: actor.id,
    userEmail: actor.email,
    action: AuditAction.SETTINGS_UPDATE,
    entity: 'Shift',
    entityId: id,
    meta,
    oldValue: { event: 'SHIFT_DELETE', name: shift.name },
  });
  return { id };
}

/* ───────────────────────────── Assignments ───────────────────────────── */

/**
 * Moves employees onto a shift from a date. Their current assignment ends the
 * day before; anything already scheduled from that date onwards is replaced.
 */
export async function assignShift(body: AssignShiftBody, actor: Actor, meta: RequestMeta) {
  const shift = await prisma.shift.findUnique({ where: { id: body.shiftId } });
  if (!shift) throw ApiError.notFound('Shift not found');
  if (!shift.isActive) throw ApiError.unprocessable('Activate this shift before assigning people to it');

  const employeeIds = [...new Set(body.employeeIds)];
  const employees = await prisma.employee.findMany({
    where: { id: { in: employeeIds }, status: { not: 'TERMINATED' } },
    select: { id: true },
  });
  if (employees.length !== employeeIds.length) throw ApiError.unprocessable('Some employees were not found or have left');

  const from = toUtcDate(body.effectiveFrom);
  const dayBefore = addUtcDays(from, -1);

  await prisma.$transaction(async (tx) => {
    await tx.shiftAssignment.deleteMany({ where: { employeeId: { in: employeeIds }, effectiveFrom: { gte: from } } });
    await tx.shiftAssignment.updateMany({
      where: { employeeId: { in: employeeIds }, effectiveFrom: { lt: from }, OR: [{ effectiveTo: null }, { effectiveTo: { gte: from } }] },
      data: { effectiveTo: dayBefore },
    });
    await tx.shiftAssignment.createMany({
      data: employeeIds.map((employeeId) => ({ employeeId, shiftId: shift.id, effectiveFrom: from, createdById: actor.id })),
    });
  });

  await recordAudit({
    userId: actor.id,
    userEmail: actor.email,
    action: AuditAction.SETTINGS_UPDATE,
    entity: 'Shift',
    entityId: shift.id,
    meta,
    newValue: { event: 'SHIFT_ASSIGN', shift: shift.name, effectiveFrom: body.effectiveFrom, employees: employeeIds.length },
  });

  return { shiftId: shift.id, effectiveFrom: body.effectiveFrom, assigned: employeeIds.length };
}

export async function listAssignments(employeeId: string, scope: EmployeeScope) {
  if (scope.mode !== 'all' && !scope.employeeIds?.includes(employeeId)) {
    throw ApiError.forbidden('You are not allowed to access this employee record');
  }
  const rows = await prisma.shiftAssignment.findMany({
    where: { employeeId },
    orderBy: { effectiveFrom: 'desc' },
    include: { shift: true },
  });
  return rows.map((row) => ({
    id: row.id,
    effectiveFrom: toDateInputValue(row.effectiveFrom),
    effectiveTo: row.effectiveTo ? toDateInputValue(row.effectiveTo) : null,
    shift: present(row.shift),
  }));
}

/** Each employee's shift today and any change already scheduled. */
export async function roster(query: RosterQuery, scope: EmployeeScope) {
  const today = officeToday();
  const where: Prisma.EmployeeWhereInput = {
    status: { not: 'TERMINATED' },
    ...(scope.mode === 'all' ? {} : { id: { in: scope.employeeIds ?? [] } }),
    ...(query.departmentId ? { departmentId: query.departmentId } : {}),
    ...(query.search
      ? {
          OR: [
            { firstName: { contains: query.search, mode: 'insensitive' } },
            { lastName: { contains: query.search, mode: 'insensitive' } },
            { employeeCode: { contains: query.search, mode: 'insensitive' } },
          ],
        }
      : {}),
  };

  const [employees, total, fallback] = await Promise.all([
    prisma.employee.findMany({
      where,
      select: {
        id: true,
        employeeCode: true,
        firstName: true,
        lastName: true,
        department: { select: { id: true, name: true } },
        designation: { select: { id: true, name: true } },
        shiftAssignments: {
          where: { OR: [{ effectiveTo: null }, { effectiveTo: { gte: today } }] },
          orderBy: { effectiveFrom: 'asc' },
          include: { shift: true },
        },
      },
      orderBy: { employeeCode: 'asc' },
      skip: (query.page - 1) * query.limit,
      take: query.limit,
    }),
    prisma.employee.count({ where }),
    prisma.shift.findFirst({ where: { isDefault: true } }),
  ]);

  const items = employees.map(({ shiftAssignments, ...employee }) => {
    const current = shiftAssignments.find((row) => row.effectiveFrom <= today);
    const upcoming = shiftAssignments.find((row) => row.effectiveFrom > today);
    const shift = current?.shift ?? fallback;
    return {
      ...employee,
      shift: shift ? present(shift) : null,
      isDefault: !current,
      since: current ? toDateInputValue(current.effectiveFrom) : null,
      upcoming: upcoming ? { effectiveFrom: toDateInputValue(upcoming.effectiveFrom), shift: present(upcoming.shift) } : null,
    };
  });

  return { items, meta: buildPaginationMeta(query.page, query.limit, total) };
}

export async function myShift(employeeId: string | null) {
  if (!employeeId) throw ApiError.unprocessable('Your user account is not linked to an employee record');
  const today = officeToday();
  const rules = await resolveShift(employeeId, today);
  const shift = rules.id ? await prisma.shift.findUnique({ where: { id: rules.id } }) : null;
  return shift ? present(shift) : { ...FALLBACK_SHIFT, lateAfter: lateAfter(FALLBACK_SHIFT), expectedWorkMinutes: expectedWorkMinutes(FALLBACK_SHIFT), overnight: false };
}
