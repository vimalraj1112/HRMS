import { AttendanceSource, AuditAction, type AttendanceStatus, type Prisma } from '@prisma/client';
import { env } from '../../config/env';
import { prisma } from '../../config/prisma';
import { hasPermission, PERMISSIONS } from '../../config/rbac';
import type { EmployeeScope } from '../../middleware/rbac.middleware';
import { recordAudit, type RequestMeta } from '../../services/audit.service';
import { ApiError } from '../../utils/ApiError';
import { buildPaginationMeta } from '../../utils/apiResponse';
import { notifyEmployee } from '../notifications/notifications.service';
import {
  crossesMidnight,
  expectedWorkMinutes,
  isShortDay,
  isWeeklyOff,
  lateAfter,
  minutesLate,
  overtimeMinutes,
  shiftMetrics,
  type ShiftRules,
} from '../shifts/shift.rules';
import { resolveShift } from '../shifts/shifts.service';
import { syncCompOff } from '../leave/comp-off.service';
import {
  addUtcDays,
  combineDateAndTime,
  countWorkingDays,
  differenceInDays,
  minutesBetween,
  toDateInputValue,
  toUtcDate,
  todayUtc,
  zonedNow,
} from '../../utils/workdays';
import type {
  AttendanceSummaryQuery,
  ClockInBody,
  ClockOutBody,
  CorrectAttendanceBody,
  ListAttendanceQuery,
  MarkAttendanceBody,
} from './attendance.validator';

export interface Actor {
  id: string;
  email: string;
  role: string;
  employeeId: string | null;
}

const ATTENDANCE_SELECT = {
  id: true,
  employeeId: true,
  date: true,
  checkIn: true,
  checkOut: true,
  totalMinutes: true,
  status: true,
  source: true,
  workFrom: true,
  workTo: true,
  notes: true,
  isCorrected: true,
  correctedAt: true,
  lateMinutes: true,
  overtimeMinutes: true,
  shift: { select: { id: true, name: true, code: true, color: true } },
  createdAt: true,
  updatedAt: true,
  employee: {
    select: {
      id: true,
      employeeCode: true,
      firstName: true,
      lastName: true,
      department: { select: { id: true, name: true } },
    },
  },
} as const;

const SELF_MARKABLE: AttendanceStatus[] = ['PRESENT', 'HALF_DAY', 'LATE'];

function scopeEmployeeFilter(scope: EmployeeScope, employeeId?: string): Prisma.EmployeeWhereInput {
  if (employeeId) {
    if (scope.mode !== 'all' && !scope.employeeIds?.includes(employeeId)) {
      throw ApiError.forbidden('You are not allowed to access this employee record');
    }
    return { id: employeeId };
  }

  if (scope.mode === 'all') return {};
  return { id: { in: scope.employeeIds ?? [] } };
}

export async function listAttendance(query: ListAttendanceQuery, scope: EmployeeScope) {
  const { page, limit, search, sortBy, sortOrder, from, to, status, source, employeeId } = query;

  const employees = await prisma.employee.findMany({
    where: {
      ...scopeEmployeeFilter(scope, employeeId),
      ...(search
        ? {
            OR: [
              { employeeCode: { contains: search, mode: 'insensitive' as const } },
              { firstName: { contains: search, mode: 'insensitive' as const } },
              { lastName: { contains: search, mode: 'insensitive' as const } },
            ],
          }
        : {}),
    },
    select: { id: true },
  });

  const employeeIds = employees.map((employee) => employee.id);

  const where: Prisma.AttendanceWhereInput = {
    employeeId: { in: employeeIds },
    ...(from || to
      ? {
          date: {
            ...(from ? { gte: toUtcDate(from) } : {}),
            ...(to ? { lte: toUtcDate(to) } : {}),
          },
        }
      : {}),
    ...(status ? { status: status } : {}),
    ...(source ? { source: source } : {}),
  };

  const primarySort: Prisma.AttendanceOrderByWithRelationInput =
    sortBy === 'status'
      ? { status: sortOrder }
      : sortBy === 'employeeCode'
        ? { employee: { employeeCode: sortOrder } }
        : { date: sortOrder };

  const [items, total] = await Promise.all([
    prisma.attendance.findMany({
      where,
      select: ATTENDANCE_SELECT,
      orderBy: [primarySort, { id: 'asc' }],
      skip: (page - 1) * limit,
      take: limit,
    }),
    prisma.attendance.count({ where }),
  ]);

  return { items, meta: buildPaginationMeta(page, limit, total) };
}

export async function attendanceSummary(query: AttendanceSummaryQuery, scope: EmployeeScope) {
  const { page, limit, month, year, employeeId, departmentId } = query;
  const monthIndex = Number(month) - 1;
  const calendarYear = Number(year);
  const range = {
    gte: new Date(Date.UTC(calendarYear, monthIndex, 1)),
    lt: new Date(Date.UTC(calendarYear, monthIndex + 1, 1)),
  };

  const employeeWhere: Prisma.EmployeeWhereInput = {
    ...scopeEmployeeFilter(scope, employeeId),
    ...(departmentId ? { departmentId } : {}),
    status: { not: 'TERMINATED' },
  };

  const [employees, totalRows] = await Promise.all([
    prisma.employee.findMany({
      where: employeeWhere,
      select: {
        id: true,
        employeeCode: true,
        firstName: true,
        lastName: true,
        department: { select: { id: true, name: true } },
      },
      orderBy: { employeeCode: 'asc' },
      skip: (page - 1) * limit,
      take: limit,
    }),
    prisma.employee.count({ where: employeeWhere }),
  ]);

  const employeeIds = employees.map((employee) => employee.id);

  const [statusCounts, minuteTotals] = await Promise.all([
    prisma.attendance.groupBy({
      by: ['employeeId', 'status'],
      where: { employeeId: { in: employeeIds }, date: range },
      _count: { _all: true },
    }),
    prisma.attendance.groupBy({
      by: ['employeeId'],
      where: { employeeId: { in: employeeIds }, date: range },
      _sum: { totalMinutes: true },
    }),
  ]);

  const countsByEmployee = new Map<string, Map<AttendanceStatus, number>>();
  for (const entry of statusCounts) {
    const bucket = countsByEmployee.get(entry.employeeId) ?? new Map<AttendanceStatus, number>();
    bucket.set(entry.status, entry._count._all);
    countsByEmployee.set(entry.employeeId, bucket);
  }

  const minutesByEmployee = new Map(
    minuteTotals.map((entry) => [entry.employeeId, entry._sum.totalMinutes ?? 0]),
  );
  const calendarDays = new Date(Date.UTC(calendarYear, monthIndex + 1, 0)).getUTCDate();

  const items = employees.map((employee) => {
    const tally = countsByEmployee.get(employee.id) ?? new Map<AttendanceStatus, number>();
    const count = (status: AttendanceStatus): number => tally.get(status) ?? 0;

    return {
      employeeId: employee.id,
      employeeCode: employee.employeeCode,
      firstName: employee.firstName,
      lastName: employee.lastName,
      department: employee.department,
      present: count('PRESENT'),
      late: count('LATE'),
      halfDay: count('HALF_DAY'),
      absent: count('ABSENT'),
      onLeave: count('ON_LEAVE'),
      holiday: count('HOLIDAY'),
      weekOff: count('WEEK_OFF'),
      calendarDays,
      totalMinutes: minutesByEmployee.get(employee.id) ?? 0,
    };
  });

  return {
    items,
    meta: buildPaginationMeta(page, limit, totalRows),
    year: calendarYear,
    month: Number(month),
  };
}

export async function markAttendance(payload: MarkAttendanceBody, actor: Actor, meta: RequestMeta) {
  const canMarkOthers = hasPermission(actor.role, PERMISSIONS.ATTENDANCE_CORRECT);
  const employeeId = payload.employeeId ?? actor.employeeId;

  if (!employeeId) {
    throw ApiError.unprocessable('Your user account is not linked to an employee record');
  }

  if (employeeId !== actor.employeeId && !canMarkOthers) {
    throw ApiError.forbidden('You can only record your own attendance');
  }

  // Typed-in times are for HR only. Everyone else records attendance with
  // clock-in / clock-out, where the server supplies the time.
  if (!canMarkOthers) {
    throw ApiError.forbidden('Use Clock in and Clock out to record your attendance');
  }

  const date = toUtcDate(payload.date);
  const dayOffset = differenceInDays(date, todayUtc());

  if (dayOffset > 0) throw ApiError.unprocessable('Attendance cannot be marked for a future date');

  const status = payload.status;

  const existing = await prisma.attendance.findUnique({
    where: { employeeId_date: { employeeId, date } },
    select: { id: true, status: true, checkIn: true, checkOut: true, totalMinutes: true, source: true },
  });

  const checkIn = payload.checkIn ? combineDateAndTime(payload.date, payload.checkIn) : null;
  const checkOut = payload.checkOut ? combineDateAndTime(payload.date, payload.checkOut) : null;
  const totalMinutes = minutesBetween(checkIn, checkOut);
  const isCorrection = existing !== null;
  const metrics = shiftMetrics(await resolveShift(employeeId, date), date, checkIn, checkOut);

  const record = await prisma.attendance.upsert({
    where: { employeeId_date: { employeeId, date } },
    create: {
      employeeId,
      date,
      status,
      checkIn,
      checkOut,
      totalMinutes,
      source: AttendanceSource.MANUAL,
      workFrom: payload.workFrom ?? null,
      workTo: payload.workTo ?? null,
      notes: payload.notes ?? null,
      ...metrics,
    },
    update: {
      status,
      checkIn,
      checkOut,
      totalMinutes,
      ...metrics,
      workFrom: payload.workFrom ?? null,
      workTo: payload.workTo ?? null,
      notes: payload.notes ?? null,
      isCorrected: true,
      correctedById: actor.employeeId,
      correctedAt: new Date(),
    },
    select: ATTENDANCE_SELECT,
  });

  await recordAudit({
    userId: actor.id,
    userEmail: actor.email,
    action: isCorrection ? AuditAction.ATTENDANCE_CORRECTION : AuditAction.ATTENDANCE_CREATE,
    entity: 'Attendance',
    entityId: record.id,
    meta,
    oldValue: existing ? { status: existing.status, checkIn: existing.checkIn, checkOut: existing.checkOut } : null,
    newValue: { status: record.status, checkIn: record.checkIn, checkOut: record.checkOut, date: record.date },
  });

  if (isCorrection && record.employeeId !== actor.employeeId) {
    await notifyEmployee(record.employeeId, {
      type: 'INFO',
      title: 'Attendance recorded for you by HR',
      message: `Your attendance for ${toDateInputValue(record.date)} is ${record.status.replace(/_/g, ' ').toLowerCase()}.`,
      link: '/attendance/my',
      entityType: 'Attendance',
      entityId: record.id,
    });
  }

  await syncCompOff(record.id);
  return record;
}

export async function correctAttendance(id: string, payload: CorrectAttendanceBody, actor: Actor, meta: RequestMeta) {
  const existing = await prisma.attendance.findUnique({
    where: { id },
    select: {
      id: true,
      employeeId: true,
      date: true,
      status: true,
      checkIn: true,
      checkOut: true,
      totalMinutes: true,
      workFrom: true,
      workTo: true,
      notes: true,
    },
  });

  if (!existing) throw ApiError.notFound('Attendance record not found');

  const dateInput = toDateInputValue(existing.date);
  const status = (payload.status) ?? existing.status;

  if (payload.status && ['HOLIDAY', 'WEEK_OFF'].includes(payload.status) && existing.checkIn) {
    throw ApiError.unprocessable('A holiday or week off cannot keep check in and check out times');
  }

  const checkIn =
    payload.checkIn !== undefined
      ? payload.checkIn
        ? combineDateAndTime(dateInput, payload.checkIn)
        : null
      : existing.checkIn;
  const checkOut =
    payload.checkOut !== undefined
      ? payload.checkOut
        ? combineDateAndTime(dateInput, payload.checkOut)
        : null
      : existing.checkOut;

  if (checkIn && checkOut && checkOut <= checkIn) {
    throw ApiError.unprocessable('Check out must be after check in');
  }

  const record = await prisma.attendance.update({
    where: { id },
    data: {
      status,
      checkIn,
      checkOut,
      totalMinutes: minutesBetween(checkIn, checkOut),
      ...shiftMetrics(await resolveShift(existing.employeeId, existing.date), existing.date, checkIn, checkOut),
      ...(payload.workFrom !== undefined ? { workFrom: payload.workFrom || null } : {}),
      ...(payload.workTo !== undefined ? { workTo: payload.workTo || null } : {}),
      ...(payload.notes !== undefined ? { notes: payload.notes || null } : {}),
      isCorrected: true,
      correctedById: actor.employeeId,
      correctedAt: new Date(),
    },
    select: ATTENDANCE_SELECT,
  });

  await recordAudit({
    userId: actor.id,
    userEmail: actor.email,
    action: AuditAction.ATTENDANCE_CORRECTION,
    entity: 'Attendance',
    entityId: id,
    meta,
    oldValue: { status: existing.status, checkIn: existing.checkIn, checkOut: existing.checkOut, totalMinutes: existing.totalMinutes },
    newValue: { status: record.status, checkIn: record.checkIn, checkOut: record.checkOut, totalMinutes: record.totalMinutes },
  });

  if (actor.employeeId !== existing.employeeId) {
    await notifyEmployee(existing.employeeId, {
      type: 'INFO',
      title: 'Attendance record updated by HR',
      message: `Your attendance for ${dateInput} is now ${record.status.replace(/_/g, ' ').toLowerCase()}.`,
      link: '/attendance/my',
      entityType: 'Attendance',
      entityId: id,
    });
  }

  await syncCompOff(record.id);
  return record;
}

/* ------------------------------------------------------------------ */
/* Self clock-in / clock-out                                           */
/* ------------------------------------------------------------------ */

/** The rules of a shift, as the clock card shows them. */
function policyFor(shift: ShiftRules) {
  return {
    timezone: env.ATTENDANCE_TIMEZONE,
    shiftName: shift.name,
    officeStart: shift.startTime,
    officeEnd: shift.endTime,
    lateAfter: lateAfter(shift),
    graceMinutes: shift.graceMinutes,
    halfDayMinutes: shift.halfDayMinutes,
    expectedWorkMinutes: expectedWorkMinutes(shift),
    overnight: crossesMidnight(shift),
  };
}

function requireEmployee(actor: Actor): string {
  if (!actor.employeeId) throw ApiError.unprocessable('Your user account is not linked to an employee record');
  return actor.employeeId;
}

function wallTime(value: Date): string {
  return value.toISOString().slice(11, 16);
}

/**
 * Yesterday's record when it is still open on an overnight shift (e.g. clocked
 * in at 22:00 for a 22:00–07:00 shift): that shift is clocked out today.
 */
async function openOvernightRecord(employeeId: string, today: Date) {
  const yesterday = addUtcDays(today, -1);
  const open = await prisma.attendance.findUnique({
    where: { employeeId_date: { employeeId, date: yesterday } },
    select: { ...ATTENDANCE_SELECT, shiftId: true },
  });
  if (!open?.checkIn || open.checkOut) return null;
  const shift = await resolveShift(employeeId, yesterday);
  return crossesMidnight(shift) ? { record: open, shift } : null;
}

/** Everything the clock card needs: the office date, the shift, today's record and any blockers. */
export async function getMyToday(actor: Actor) {
  const employeeId = requireEmployee(actor);
  const now = zonedNow(env.ATTENDANCE_TIMEZONE);
  const date = toUtcDate(now.date);
  const shift = await resolveShift(employeeId, date);

  const [todayRecord, overnight, leave, holiday] = await Promise.all([
    prisma.attendance.findUnique({ where: { employeeId_date: { employeeId, date } }, select: ATTENDANCE_SELECT }),
    openOvernightRecord(employeeId, date),
    prisma.leaveRequest.findFirst({
      where: { employeeId, status: 'APPROVED', startDate: { lte: date }, endDate: { gte: date } },
      select: { id: true, leaveType: { select: { name: true } } },
    }),
    prisma.holiday.findFirst({ where: { isActive: true, date }, select: { name: true } }),
  ]);

  // An overnight shift still running from yesterday is the one to clock out of.
  const carriedOver = !todayRecord && overnight ? overnight.record : null;
  const record = todayRecord ?? carriedOver;

  const missedClockOut = await prisma.attendance.findFirst({
    where: {
      employeeId,
      date: { lt: carriedOver ? addUtcDays(date, -1) : date, gte: addUtcDays(date, -7) },
      checkIn: { not: null },
      checkOut: null,
    },
    orderBy: { date: 'desc' },
    select: { date: true },
  });

  return {
    date: now.date,
    now: now.wall.toISOString(),
    policy: policyFor(carriedOver && overnight ? overnight.shift : shift),
    record,
    carriedOver: Boolean(carriedOver),
    onLeave: leave ? { name: leave.leaveType.name } : null,
    holiday: holiday ? { name: holiday.name } : null,
    isWeekend: isWeeklyOff(shift, date),
    missedClockOut: missedClockOut ? toDateInputValue(missedClockOut.date) : null,
  };
}

export async function clockIn(payload: ClockInBody, actor: Actor, meta: RequestMeta) {
  const employeeId = requireEmployee(actor);
  const now = zonedNow(env.ATTENDANCE_TIMEZONE);
  const date = toUtcDate(now.date);

  if (await openOvernightRecord(employeeId, date)) {
    throw ApiError.conflict('Clock out of your overnight shift before clocking in again');
  }

  const approvedLeave = await prisma.leaveRequest.findFirst({
    where: { employeeId, status: 'APPROVED', startDate: { lte: date }, endDate: { gte: date } },
    select: { id: true },
  });
  if (approvedLeave) throw ApiError.unprocessable('You are on approved leave today, so you cannot clock in');

  const existing = await prisma.attendance.findUnique({
    where: { employeeId_date: { employeeId, date } },
    select: { status: true, checkIn: true },
  });
  if (existing?.checkIn) {
    throw ApiError.conflict(`You already clocked in today at ${wallTime(existing.checkIn)}`);
  }
  if (existing) {
    throw ApiError.conflict(
      `Today is already recorded as ${existing.status.replace(/_/g, ' ').toLowerCase()}. Ask HR to correct it if this is wrong.`,
    );
  }

  const shift = await resolveShift(employeeId, date);
  const late = minutesLate(shift, date, now.wall);

  const record = await prisma.attendance.create({
    data: {
      employeeId,
      date,
      status: late > 0 ? 'LATE' : 'PRESENT',
      checkIn: now.wall,
      source: AttendanceSource.SYSTEM,
      ipAddress: meta.ip || null,
      workFrom: payload.workFrom ?? null,
      notes: payload.notes ?? null,
      shiftId: shift.id,
      lateMinutes: late,
    },
    select: ATTENDANCE_SELECT,
  });

  await recordAudit({
    userId: actor.id,
    userEmail: actor.email,
    action: AuditAction.ATTENDANCE_CREATE,
    entity: 'Attendance',
    entityId: record.id,
    meta,
    newValue: { event: 'CLOCK_IN', status: record.status, checkIn: record.checkIn, date: record.date, shift: shift.code },
  });

  await syncCompOff(record.id);
  return record;
}

export async function clockOut(payload: ClockOutBody, actor: Actor, meta: RequestMeta) {
  const employeeId = requireEmployee(actor);
  const now = zonedNow(env.ATTENDANCE_TIMEZONE);
  const date = toUtcDate(now.date);

  const today = await prisma.attendance.findUnique({
    where: { employeeId_date: { employeeId, date } },
    select: { id: true, date: true, status: true, checkIn: true, checkOut: true, notes: true },
  });

  let existing = today;
  let shift: ShiftRules | null = null;
  if (!today?.checkIn) {
    const overnight = await openOvernightRecord(employeeId, date);
    if (overnight) {
      existing = overnight.record;
      shift = overnight.shift;
    }
  }

  if (!existing?.checkIn) throw ApiError.unprocessable('You have not clocked in today');
  if (existing.checkOut) {
    throw ApiError.conflict(`You already clocked out today at ${wallTime(existing.checkOut)}`);
  }

  shift ??= await resolveShift(employeeId, existing.date);
  const totalMinutes = Math.max(0, Math.round((now.wall.getTime() - existing.checkIn.getTime()) / 60_000));
  const shortDay = SELF_MARKABLE.includes(existing.status) && isShortDay(shift, totalMinutes);
  const status: AttendanceStatus = shortDay ? 'HALF_DAY' : existing.status;
  const notes = payload.notes
    ? existing.notes
      ? `${existing.notes}\n${payload.notes}`.slice(0, 255)
      : payload.notes
    : existing.notes;

  const record = await prisma.attendance.update({
    where: { id: existing.id },
    data: { checkOut: now.wall, totalMinutes, status, notes, shiftId: shift.id, overtimeMinutes: overtimeMinutes(shift, totalMinutes) },
    select: ATTENDANCE_SELECT,
  });

  await recordAudit({
    userId: actor.id,
    userEmail: actor.email,
    action: AuditAction.ATTENDANCE_UPDATE,
    entity: 'Attendance',
    entityId: record.id,
    meta,
    oldValue: { status: existing.status, checkOut: null },
    newValue: { event: 'CLOCK_OUT', status: record.status, checkOut: record.checkOut, totalMinutes },
  });

  await syncCompOff(record.id);
  return record;
}

export async function workingDayCount(startDate: Date, endDate: Date): Promise<number> {
  const holidays = await prisma.holiday.findMany({
    where: { isActive: true, date: { gte: startDate, lte: endDate } },
    select: { date: true },
  });

  return countWorkingDays(startDate, endDate, new Set(holidays.map((holiday) => toDateInputValue(holiday.date))));
}
