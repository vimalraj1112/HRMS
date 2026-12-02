import { AttendanceSource, AuditAction, type AttendanceStatus, type Prisma } from '@prisma/client';
import { env } from '../../config/env';
import { prisma } from '../../config/prisma';
import { hasPermission, PERMISSIONS } from '../../config/rbac';
import { recordAudit, type RequestMeta } from '../../services/audit.service';
import { ApiError } from '../../utils/ApiError';
import { buildPaginationMeta } from '../../utils/apiResponse';
import { addUtcDays, combineDateAndTime, toDateInputValue, toUtcDate, zonedNow } from '../../utils/workdays';
import { syncCompOff } from '../leave/comp-off.service';
import { notifyEmployee, notifyRole } from '../notifications/notifications.service';
import { crossesMidnight, isShortDay, minutesLate, shiftMetrics } from '../shifts/shift.rules';
import { resolveShift } from '../shifts/shifts.service';
import type { CreateAttendanceRequestBody, DecideAttendanceRequestBody, ListAttendanceRequestsQuery } from './attendance-requests.validator';

export interface Actor {
  id: string;
  email: string;
  role: string;
  employeeId: string | null;
}

/** How far back an employee can ask for a correction. */
export const CORRECTION_WINDOW_DAYS = 30;

const REQUEST_SELECT = {
  id: true,
  employeeId: true,
  date: true,
  checkIn: true,
  checkOut: true,
  reason: true,
  status: true,
  approverId: true,
  decidedAt: true,
  remark: true,
  createdAt: true,
  employee: {
    select: { id: true, employeeCode: true, firstName: true, lastName: true, department: { select: { name: true } } },
  },
  approver: { select: { id: true, firstName: true, lastName: true } },
} as const;

const wall = (value: Date | null | undefined): string | null => (value ? value.toISOString().slice(11, 16) : null);

/** Adds what is currently recorded for each request's day, so approvers can compare. */
async function withCurrent<T extends { employeeId: string; date: Date }>(rows: T[]) {
  if (rows.length === 0) return [];
  const records = await prisma.attendance.findMany({
    where: { OR: rows.map((row) => ({ employeeId: row.employeeId, date: row.date })) },
    select: { employeeId: true, date: true, status: true, checkIn: true, checkOut: true },
  });
  const byKey = new Map(records.map((record) => [`${record.employeeId}:${toDateInputValue(record.date)}`, record]));
  return rows.map((row) => {
    const current = byKey.get(`${row.employeeId}:${toDateInputValue(row.date)}`);
    return {
      ...row,
      date: toDateInputValue(row.date),
      current: current ? { status: current.status, checkIn: wall(current.checkIn), checkOut: wall(current.checkOut) } : null,
    };
  });
}

export async function createRequest(body: CreateAttendanceRequestBody, actor: Actor) {
  if (!actor.employeeId) throw ApiError.unprocessable('Your user account is not linked to an employee record');
  const employeeId = actor.employeeId;

  const today = toUtcDate(zonedNow(env.ATTENDANCE_TIMEZONE).date);
  const date = toUtcDate(body.date);
  if (date > today) throw ApiError.unprocessable('You can only correct today or earlier days');
  if (date < addUtcDays(today, -CORRECTION_WINDOW_DAYS)) {
    throw ApiError.unprocessable(`Corrections can be requested for the last ${CORRECTION_WINDOW_DAYS} days. Ask HR for older days.`);
  }

  const [employee, existing, pending, leave] = await Promise.all([
    prisma.employee.findUnique({ where: { id: employeeId }, select: { managerId: true, firstName: true, lastName: true } }),
    prisma.attendance.findUnique({ where: { employeeId_date: { employeeId, date } }, select: { checkIn: true, checkOut: true } }),
    prisma.attendanceRequest.findFirst({ where: { employeeId, date, status: 'PENDING' }, select: { id: true } }),
    prisma.leaveRequest.findFirst({
      where: { employeeId, status: 'APPROVED', startDate: { lte: date }, endDate: { gte: date } },
      select: { id: true },
    }),
  ]);
  if (!employee) throw ApiError.notFound('Employee record not found');
  if (pending) throw ApiError.conflict('You already have a pending correction for this day');
  if (leave) throw ApiError.unprocessable('You are on approved leave that day. Cancel the leave first if you worked.');

  const checkIn = body.checkIn ?? wall(existing?.checkIn);
  const checkOut = body.checkOut ?? wall(existing?.checkOut);
  if (!checkIn) throw ApiError.unprocessable('Add your check-in time; there is none recorded for that day');
  if (checkOut && checkOut <= checkIn && !crossesMidnight(await resolveShift(employeeId, date))) {
    throw ApiError.unprocessable('Check out must be after check in');
  }
  if (body.checkIn === wall(existing?.checkIn) && body.checkOut === wall(existing?.checkOut)) {
    throw ApiError.unprocessable('These times are already recorded');
  }

  const request = await prisma.attendanceRequest.create({
    data: {
      employeeId,
      date,
      checkIn: body.checkIn ?? null,
      checkOut: body.checkOut ?? null,
      reason: body.reason,
      approverId: employee.managerId,
    },
    select: REQUEST_SELECT,
  });

  const name = `${employee.firstName} ${employee.lastName}`;
  const notice = {
    type: 'INFO' as const,
    title: `Attendance correction from ${name}`,
    message: `${name} asked to correct ${body.date}${body.checkIn ? `: in ${body.checkIn}` : ''}${body.checkOut ? `${body.checkIn ? ',' : ':'} out ${body.checkOut}` : ''}. Reason: ${body.reason}`,
    link: '/attendance/requests',
    entityType: 'AttendanceRequest',
    entityId: request.id,
  };
  if (employee.managerId) await notifyEmployee(employee.managerId, notice);
  else await notifyRole(['HR_ADMIN', 'HR_MANAGER'], notice);

  return (await withCurrent([request]))[0];
}

export async function listMine(query: ListAttendanceRequestsQuery, actor: Actor) {
  if (!actor.employeeId) return { items: [], meta: buildPaginationMeta(query.page, query.limit, 0) };
  const where: Prisma.AttendanceRequestWhereInput = { employeeId: actor.employeeId, ...(query.status ? { status: query.status } : {}) };
  const [items, total] = await Promise.all([
    prisma.attendanceRequest.findMany({ where, select: REQUEST_SELECT, orderBy: { createdAt: 'desc' }, skip: (query.page - 1) * query.limit, take: query.limit }),
    prisma.attendanceRequest.count({ where }),
  ]);
  return { items: await withCurrent(items), meta: buildPaginationMeta(query.page, query.limit, total) };
}

/** HR sees every request; managers see the ones addressed to them. */
export async function listInbox(query: ListAttendanceRequestsQuery, actor: Actor) {
  const isHr = hasPermission(actor.role, PERMISSIONS.ATTENDANCE_CORRECT);
  if (!isHr && !actor.employeeId) return { items: [], meta: buildPaginationMeta(query.page, query.limit, 0) };
  const where: Prisma.AttendanceRequestWhereInput = {
    ...(isHr ? {} : { approverId: actor.employeeId }),
    ...(actor.employeeId ? { employeeId: { not: actor.employeeId } } : {}),
    status: query.status ?? 'PENDING',
  };
  const [items, total] = await Promise.all([
    prisma.attendanceRequest.findMany({ where, select: REQUEST_SELECT, orderBy: { createdAt: 'asc' }, skip: (query.page - 1) * query.limit, take: query.limit }),
    prisma.attendanceRequest.count({ where }),
  ]);
  return { items: await withCurrent(items), meta: buildPaginationMeta(query.page, query.limit, total) };
}

export async function decide(id: string, body: DecideAttendanceRequestBody, actor: Actor, meta: RequestMeta) {
  const request = await prisma.attendanceRequest.findUnique({ where: { id }, select: REQUEST_SELECT });
  if (!request) throw ApiError.notFound('Correction request not found');
  if (request.status !== 'PENDING') throw ApiError.conflict(`This request has already been ${request.status.toLowerCase()}`);
  if (request.employeeId === actor.employeeId) throw ApiError.forbidden('You cannot decide your own request');

  const isHr = hasPermission(actor.role, PERMISSIONS.ATTENDANCE_CORRECT);
  const isApprover = actor.employeeId !== null && request.approverId === actor.employeeId;
  if (!isHr && !isApprover) throw ApiError.forbidden('Only the employee’s manager or HR can decide this request');

  const date = request.date;
  const day = toDateInputValue(date);
  let attendanceId: string | null = null;

  if (body.decision === 'APPROVE') {
    const existing = await prisma.attendance.findUnique({
      where: { employeeId_date: { employeeId: request.employeeId, date } },
      select: { id: true, status: true, checkIn: true, checkOut: true, notes: true },
    });
    const shift = await resolveShift(request.employeeId, date);
    const inTime = request.checkIn ?? wall(existing?.checkIn);
    const outTime = request.checkOut ?? wall(existing?.checkOut);
    if (!inTime) throw ApiError.unprocessable('There is no check-in time to record');

    const checkIn = combineDateAndTime(day, inTime);
    let checkOut = outTime ? combineDateAndTime(day, outTime) : null;
    if (checkOut && checkOut <= checkIn) {
      if (!crossesMidnight(shift)) throw ApiError.unprocessable('Check out must be after check in');
      checkOut = addUtcDays(checkOut, 1);
    }
    const totalMinutes = checkOut ? Math.round((checkOut.getTime() - checkIn.getTime()) / 60_000) : null;
    const status: AttendanceStatus =
      totalMinutes !== null && isShortDay(shift, totalMinutes) ? 'HALF_DAY' : minutesLate(shift, date, checkIn) > 0 ? 'LATE' : 'PRESENT';
    const note = `Correction approved: ${request.reason}`.slice(0, 255);
    const fields = {
      status,
      checkIn,
      checkOut,
      totalMinutes,
      ...shiftMetrics(shift, date, checkIn, checkOut),
      isCorrected: true,
      correctedById: actor.employeeId,
      correctedAt: new Date(),
    };

    const saved = await prisma.attendance.upsert({
      where: { employeeId_date: { employeeId: request.employeeId, date } },
      create: { employeeId: request.employeeId, date, ...fields, source: AttendanceSource.MANUAL, notes: note },
      update: { ...fields, notes: existing?.notes ? `${existing.notes}\n${note}`.slice(0, 255) : note },
      select: { id: true },
    });
    attendanceId = saved.id;
    await syncCompOff(saved.id);

    await recordAudit({
      userId: actor.id,
      userEmail: actor.email,
      action: AuditAction.ATTENDANCE_CORRECTION,
      entity: 'Attendance',
      entityId: saved.id,
      meta,
      oldValue: existing ? { status: existing.status, checkIn: existing.checkIn, checkOut: existing.checkOut } : null,
      newValue: { status, checkIn, checkOut, via: 'CORRECTION_REQUEST', requestId: request.id },
    });
  }

  const decided = await prisma.attendanceRequest.update({
    where: { id },
    data: {
      status: body.decision === 'APPROVE' ? 'APPROVED' : 'REJECTED',
      decidedById: actor.id,
      decidedAt: new Date(),
      remark: body.remark ?? null,
      attendanceId,
    },
    select: REQUEST_SELECT,
  });

  await notifyEmployee(request.employeeId, {
    type: body.decision === 'APPROVE' ? 'SUCCESS' : 'WARNING',
    title: body.decision === 'APPROVE' ? `Attendance for ${day} corrected` : `Correction for ${day} was declined`,
    message:
      body.decision === 'APPROVE'
        ? `Your correction was approved and the day has been updated.${body.remark ? ` Note: ${body.remark}` : ''}`
        : `Reason: ${body.remark ?? 'not given'}`,
    link: '/attendance/my',
    entityType: 'AttendanceRequest',
    entityId: id,
  });

  return (await withCurrent([decided]))[0];
}

export async function cancel(id: string, actor: Actor) {
  const request = await prisma.attendanceRequest.findUnique({ where: { id }, select: { id: true, employeeId: true, status: true } });
  if (!request || request.employeeId !== actor.employeeId) throw ApiError.notFound('Correction request not found');
  if (request.status !== 'PENDING') throw ApiError.conflict('Only pending requests can be cancelled');
  const cancelled = await prisma.attendanceRequest.update({ where: { id }, data: { status: 'CANCELLED' }, select: REQUEST_SELECT });
  return (await withCurrent([cancelled]))[0];
}

/** How many requests are waiting for this person (for the dashboard). */
export async function pendingForApprover(actor: Actor): Promise<number> {
  const isHr = hasPermission(actor.role, PERMISSIONS.ATTENDANCE_CORRECT);
  if (!isHr && !actor.employeeId) return 0;
  return prisma.attendanceRequest.count({
    where: { status: 'PENDING', ...(isHr ? {} : { approverId: actor.employeeId }), ...(actor.employeeId ? { employeeId: { not: actor.employeeId } } : {}) },
  });
}
