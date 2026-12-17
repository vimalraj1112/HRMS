import { AuditAction, type BillingType, type Prisma, type TimesheetEntryStatus } from '@prisma/client';
import { hasPermission, PERMISSIONS } from '../../config/rbac';
import { prisma } from '../../config/prisma';
import { resolveEmployeeScope } from '../../middleware/rbac.middleware';
import { recordAudit, type RequestMeta } from '../../services/audit.service';
import type { AuthUser } from '../../types/auth';
import { ApiError } from '../../utils/ApiError';
import { buildPaginationMeta } from '../../utils/apiResponse';
import { addUtcDays, eachUtcDay, toDateInputValue, toUtcDate, todayUtc } from '../../utils/workdays';
import { notifyEmployee, notifyRole } from '../notifications/notifications.service';
import { myProjects } from '../projects/projects.service';
import { listWeeklyTimesheets, startOfWeekUtc } from './timesheet.service';
import {
  MAX_DAY_MINUTES,
  type DecideTimesheetBody,
  type SaveTimesheetWeekBody,
  type SubmitTimesheetWeekBody,
  type TimesheetApprovalsQuery,
} from './timesheet.validator';

/**
 * Project timesheets: employees log hours per project per day in a weekly grid,
 * each line Billable, Non-billable or Exceptional. Every project's lines are
 * approved by that project's manager (HR can approve anything), so the status
 * is kept on the entries and the week's status is worked out from them.
 */

export type WeekStatus = 'EMPTY' | TimesheetEntryStatus;

/** Lines still in the employee's hands. Submitted lines wait for the manager; approved lines are final. */
const EDITABLE: TimesheetEntryStatus[] = ['DRAFT', 'REJECTED'];

/** A rejection needs attention first, then unsent work, then what waits for approval. */
export function weekStatusOf(statuses: readonly TimesheetEntryStatus[]): WeekStatus {
  if (statuses.length === 0) return 'EMPTY';
  if (statuses.includes('REJECTED')) return 'REJECTED';
  if (statuses.includes('DRAFT')) return 'DRAFT';
  if (statuses.includes('SUBMITTED')) return 'SUBMITTED';
  return 'APPROVED';
}

const PERSON_SELECT = { id: true, employeeCode: true, firstName: true, lastName: true } as const;

const PROJECT_SUMMARY_SELECT = {
  id: true,
  code: true,
  name: true,
  clientName: true,
  managerId: true,
  department: { select: { id: true, name: true, code: true } },
  manager: { select: PERSON_SELECT },
} as const;

const ENTRY_SELECT = {
  id: true,
  projectId: true,
  date: true,
  minutes: true,
  billingType: true,
  description: true,
  status: true,
  decidedAt: true,
  decisionNote: true,
  approver: { select: PERSON_SELECT },
  project: { select: PROJECT_SUMMARY_SELECT },
} as const;

type EntryRow = Prisma.TimesheetEntryGetPayload<{ select: typeof ENTRY_SELECT }>;

interface Actor {
  id: string;
  email: string;
}

export interface BillingTotals {
  billableMinutes: number;
  nonBillableMinutes: number;
  exceptionalMinutes: number;
  totalMinutes: number;
}

function emptyTotals(): BillingTotals {
  return { billableMinutes: 0, nonBillableMinutes: 0, exceptionalMinutes: 0, totalMinutes: 0 };
}

function addToTotals(totals: BillingTotals, billingType: BillingType, minutes: number): void {
  totals.totalMinutes += minutes;
  if (billingType === 'BILLABLE') totals.billableMinutes += minutes;
  else if (billingType === 'NON_BILLABLE') totals.nonBillableMinutes += minutes;
  else totals.exceptionalMinutes += minutes;
}

/** Groups day entries into grid lines: one per project, billing type and description. */
function toLines(entries: EntryRow[]) {
  const lines = new Map<
    string,
    {
      projectId: string;
      project: EntryRow['project'];
      billingType: BillingType;
      description: string | null;
      statuses: TimesheetEntryStatus[];
      decisionNote: string | null;
      decidedAt: Date | null;
      approver: EntryRow['approver'];
      days: Record<string, number>;
      totalMinutes: number;
    }
  >();

  for (const entry of entries) {
    const key = `${entry.projectId}|${entry.billingType}|${entry.description ?? ''}`;
    let line = lines.get(key);
    if (!line) {
      line = {
        projectId: entry.projectId,
        project: entry.project,
        billingType: entry.billingType,
        description: entry.description,
        statuses: [],
        decisionNote: null,
        decidedAt: null,
        approver: entry.approver,
        days: {},
        totalMinutes: 0,
      };
      lines.set(key, line);
    }
    line.statuses.push(entry.status);
    line.decisionNote ??= entry.decisionNote;
    line.decidedAt ??= entry.decidedAt;
    const date = toDateInputValue(entry.date);
    line.days[date] = (line.days[date] ?? 0) + entry.minutes;
    line.totalMinutes += entry.minutes;
  }

  return [...lines.values()]
    .map(({ statuses, ...line }) => {
      const status = weekStatusOf(statuses) as TimesheetEntryStatus;
      return { ...line, status, editable: EDITABLE.includes(status) };
    })
    .sort((left, right) => left.project.code.localeCompare(right.project.code) || left.billingType.localeCompare(right.billingType));
}

/* ───────────────────────────── Access ───────────────────────────── */

/**
 * Whose timesheet a request is about. Anyone may open their own; HR may open
 * anyone's; a people manager their team's; a project manager the timesheets of
 * their project's members.
 */
export async function resolveTimesheetEmployee(
  req: Parameters<typeof resolveEmployeeScope>[0],
  requestedId: string | undefined,
): Promise<string> {
  const user = req.user as AuthUser;
  const self = user.employeeId;
  const target = requestedId ?? self;
  if (!target) throw ApiError.unprocessable('Your account is not linked to an employee record, so it has no timesheet.');
  if (target === self) return target;

  if (hasPermission(user.role, PERMISSIONS.TIMESHEET_READ_ANY) || hasPermission(user.role, PERMISSIONS.TIMESHEET_APPROVE_ANY)) {
    return target;
  }
  if (hasPermission(user.role, PERMISSIONS.TIMESHEET_READ_TEAM)) {
    const scope = await resolveEmployeeScope(req);
    if (scope.employeeIds?.includes(target)) return target;
  }
  if (self) {
    const managesThem = await prisma.projectMember.count({
      where: { employeeId: target, project: { managerId: self } },
    });
    if (managesThem > 0) return target;
  }
  throw ApiError.forbidden('You are not allowed to see this timesheet');
}

/* ───────────────────────────── The week grid ───────────────────────────── */

export async function getTimesheetWeek(employeeId: string, weekOf?: string) {
  const weekStart = startOfWeekUtc(weekOf ? toUtcDate(weekOf) : todayUtc());
  const weekEnd = addUtcDays(weekStart, 6);
  const weekStartIso = toDateInputValue(weekStart);

  const employee = await prisma.employee.findUnique({
    where: { id: employeeId },
    select: { ...PERSON_SELECT, department: { select: { id: true, name: true } } },
  });
  if (!employee) throw ApiError.notFound('Employee not found');

  const [week, attendance, available] = await Promise.all([
    prisma.timesheetWeek.findUnique({
      where: { employeeId_weekStart: { employeeId, weekStart } },
      select: {
        id: true,
        submittedAt: true,
        entries: { select: ENTRY_SELECT, orderBy: [{ date: 'asc' }] },
      },
    }),
    // Attended hours from the attendance timesheet, so differences can be flagged.
    listWeeklyTimesheets(
      { page: 1, limit: 1, sortOrder: 'desc', employeeId, weekOf: weekStartIso },
      { mode: 'all', employeeIds: null },
    ),
    myProjects(employeeId),
  ]);

  const attendanceDays = attendance.items[0]?.days ?? [];
  const entries = week?.entries ?? [];
  const lines = toLines(entries);

  const totals = emptyTotals();
  const byDay: Record<string, number> = {};
  for (const entry of entries) {
    addToTotals(totals, entry.billingType, entry.minutes);
    const date = toDateInputValue(entry.date);
    byDay[date] = (byDay[date] ?? 0) + entry.minutes;
  }

  return {
    employee,
    week: {
      id: week?.id ?? null,
      start: weekStartIso,
      end: toDateInputValue(weekEnd),
      status: weekStatusOf(entries.map((entry) => entry.status)),
      submittedAt: week?.submittedAt ?? null,
      isCurrentWeek: weekStart.getTime() === startOfWeekUtc(todayUtc()).getTime(),
    },
    days: eachUtcDay(weekStart, weekEnd).map((date, index) => {
      const iso = toDateInputValue(date);
      const day = attendanceDays[index];
      return {
        date: iso,
        weekday: day?.weekday ?? '',
        standardMinutes: day?.standardMinutes ?? 0,
        attendedMinutes: day?.workedMinutes ?? 0,
        attendanceStatus: day?.status ?? 'UNMARKED',
        isWeeklyOff: day?.isWeeklyOff ?? false,
        isHoliday: day?.isHoliday ?? false,
        holidayName: day?.holidayName ?? null,
        isLeave: day?.isLeave ?? false,
        leaveType: day?.leaveType ?? null,
        isFuture: day?.isFuture ?? false,
        loggedMinutes: byDay[iso] ?? 0,
      };
    }),
    lines,
    totals,
    /** Projects this employee can add lines for. */
    projects: available.member,
  };
}

const coversDate = (start: Date | null, end: Date | null, date: Date): boolean =>
  (!start || start.getTime() <= date.getTime()) && (!end || end.getTime() >= date.getTime());

export async function saveTimesheetWeek(
  employeeId: string,
  payload: SaveTimesheetWeekBody,
  actor: Actor,
  meta: RequestMeta,
) {
  const weekStart = toUtcDate(payload.weekStart);
  const weekEnd = addUtcDays(weekStart, 6);

  const [existing, projects] = await Promise.all([
    prisma.timesheetEntry.findMany({
      where: { employeeId, week: { weekStart } },
      select: { projectId: true, date: true, minutes: true, status: true, project: { select: { code: true } } },
    }),
    prisma.project.findMany({
      where: { id: { in: [...new Set(payload.lines.map((line) => line.projectId))] } },
      select: {
        id: true,
        code: true,
        status: true,
        startDate: true,
        endDate: true,
        members: { where: { employeeId }, select: { startDate: true, endDate: true } },
      },
    }),
  ]);

  // Submitted and approved lines stay as they are, and count towards each day's total.
  const locked = new Map<string, string>();
  const dayMinutes = new Map<string, number>();
  for (const entry of existing) {
    if (EDITABLE.includes(entry.status)) continue;
    locked.set(entry.projectId, entry.project.code);
    const date = toDateInputValue(entry.date);
    dayMinutes.set(date, (dayMinutes.get(date) ?? 0) + entry.minutes);
  }

  const projectById = new Map(projects.map((project) => [project.id, project]));
  const seen = new Set<string>();
  const rows: Prisma.TimesheetEntryCreateManyInput[] = [];

  for (const [index, line] of payload.lines.entries()) {
    const field = `lines.${index}`;
    const project = projectById.get(line.projectId);
    if (!project) throw ApiError.badRequest('Project not found', [{ field: `${field}.projectId`, message: 'Project not found' }]);

    const key = `${line.projectId}|${line.billingType}|${line.description ?? ''}`;
    if (seen.has(key)) {
      throw ApiError.badRequest(`${project.code} has the same billing type and description twice. Combine the two lines.`);
    }
    seen.add(key);

    if (locked.has(line.projectId)) {
      throw ApiError.conflict(
        `Your time on ${project.code} for this week has been submitted, so it can't be changed unless the project manager rejects it.`,
      );
    }
    const membership = project.members[0];
    if (!membership) throw ApiError.unprocessable(`You are not a member of project ${project.code}.`);
    if (project.status !== 'ACTIVE') throw ApiError.unprocessable(`Project ${project.code} is not active, so time can't be logged to it.`);

    for (const day of line.days) {
      if (day.minutes === 0) continue;
      const date = toUtcDate(day.date);
      if (date.getTime() < weekStart.getTime() || date.getTime() > weekEnd.getTime()) {
        throw ApiError.badRequest(`${day.date} is not in the week of ${payload.weekStart}.`);
      }
      if (!coversDate(project.startDate, project.endDate, date)) {
        throw ApiError.unprocessable(`Project ${project.code} does not run on ${day.date}.`);
      }
      if (!coversDate(membership.startDate, membership.endDate, date)) {
        throw ApiError.unprocessable(`You are not assigned to ${project.code} on ${day.date}.`);
      }
      const total = (dayMinutes.get(day.date) ?? 0) + day.minutes;
      if (total > MAX_DAY_MINUTES) throw ApiError.unprocessable(`More than 24 hours are logged on ${day.date}.`);
      dayMinutes.set(day.date, total);

      rows.push({
        weekId: '', // set below, once the week row exists
        employeeId,
        projectId: line.projectId,
        date,
        minutes: day.minutes,
        billingType: line.billingType,
        description: line.description ?? null,
        status: 'DRAFT',
      });
    }
  }

  await prisma.$transaction(async (tx) => {
    const week = await tx.timesheetWeek.upsert({
      where: { employeeId_weekStart: { employeeId, weekStart } },
      create: { employeeId, weekStart },
      update: {},
      select: { id: true },
    });
    await tx.timesheetEntry.deleteMany({ where: { weekId: week.id, status: { in: EDITABLE } } });
    if (rows.length > 0) await tx.timesheetEntry.createMany({ data: rows.map((row) => ({ ...row, weekId: week.id })) });
  });

  await recordAudit({
    userId: actor.id,
    userEmail: actor.email,
    action: AuditAction.TIMESHEET_SAVE,
    entity: 'TimesheetWeek',
    entityId: `${employeeId}:${payload.weekStart}`,
    meta,
    newValue: { weekStart: payload.weekStart, lines: payload.lines.length, entries: rows.length },
  });

  return getTimesheetWeek(employeeId, payload.weekStart);
}

const HR_APPROVER_ROLES = ['HR_ADMIN', 'HR_MANAGER'] as const;

export async function submitTimesheetWeek(
  employeeId: string,
  payload: SubmitTimesheetWeekBody,
  actor: Actor,
  meta: RequestMeta,
) {
  const weekStart = toUtcDate(payload.weekStart);

  const week = await prisma.timesheetWeek.findUnique({
    where: { employeeId_weekStart: { employeeId, weekStart } },
    select: {
      id: true,
      employee: { select: PERSON_SELECT },
      entries: {
        where: { status: { in: EDITABLE } },
        select: { projectId: true, minutes: true, project: { select: { code: true, name: true, managerId: true } } },
      },
    },
  });
  if (!week || week.entries.length === 0) throw ApiError.unprocessable('There is no unsent time to submit for this week.');

  const byProject = new Map<string, { code: string; name: string; managerId: string; minutes: number }>();
  for (const entry of week.entries) {
    const current = byProject.get(entry.projectId) ?? { ...entry.project, minutes: 0 };
    current.minutes += entry.minutes;
    byProject.set(entry.projectId, current);
  }

  const now = new Date();
  await prisma.$transaction([
    ...[...byProject.entries()].map(([projectId, project]) =>
      prisma.timesheetEntry.updateMany({
        where: { weekId: week.id, projectId, status: { in: EDITABLE } },
        data: { status: 'SUBMITTED', approverId: project.managerId, decidedById: null, decidedAt: null, decisionNote: null },
      }),
    ),
    prisma.timesheetWeek.update({ where: { id: week.id }, data: { submittedAt: now } }),
  ]);

  // One notification per approver, listing their projects.
  const name = `${week.employee.firstName} ${week.employee.lastName}`;
  const byApprover = new Map<string, string[]>();
  for (const project of byProject.values()) {
    // Nobody approves their own time: a manager's hours on their own project go to HR.
    const approver = project.managerId === employeeId ? 'HR' : project.managerId;
    byApprover.set(approver, [...(byApprover.get(approver) ?? []), project.code]);
  }
  const link = `/timesheets/projects?tab=approvals&weekOf=${payload.weekStart}`;
  await Promise.all(
    [...byApprover.entries()].map(([approver, codes]) => {
      const notice = {
        type: 'INFO' as const,
        title: 'Timesheet waiting for approval',
        message: `${name} submitted time on ${codes.join(', ')} for the week of ${payload.weekStart}.`,
        link,
        entityType: 'TimesheetWeek',
        entityId: week.id,
      };
      return approver === 'HR' ? notifyRole(HR_APPROVER_ROLES, notice) : notifyEmployee(approver, notice);
    }),
  );

  await recordAudit({
    userId: actor.id,
    userEmail: actor.email,
    action: AuditAction.TIMESHEET_SUBMIT,
    entity: 'TimesheetWeek',
    entityId: week.id,
    meta,
    newValue: {
      weekStart: payload.weekStart,
      projects: [...byProject.values()].map((project) => ({ code: project.code, minutes: project.minutes })),
    },
  });

  return getTimesheetWeek(employeeId, payload.weekStart);
}

/* ───────────────────────────── Approvals ───────────────────────────── */

/** HR sees every project's lines; anyone else the lines on projects they manage, except their own. */
function approvalScope(user: AuthUser): Prisma.TimesheetEntryWhereInput {
  if (hasPermission(user.role, PERMISSIONS.TIMESHEET_APPROVE_ANY)) return {};
  if (!user.employeeId) return { id: { in: [] } };
  return { project: { managerId: user.employeeId }, employeeId: { not: user.employeeId } };
}

export async function listTimesheetApprovals(query: TimesheetApprovalsQuery, user: AuthUser) {
  const { page, limit, status, weekOf, projectId, departmentId, employeeId, search } = query;

  const where: Prisma.TimesheetEntryWhereInput = {
    AND: [
      approvalScope(user),
      status === 'ALL' ? { status: { not: 'DRAFT' } } : { status },
      weekOf ? { week: { weekStart: startOfWeekUtc(toUtcDate(weekOf)) } } : {},
      projectId ? { projectId } : {},
      departmentId ? { project: { departmentId } } : {},
      employeeId ? { employeeId } : {},
      search
        ? {
            OR: [
              { employee: { firstName: { contains: search, mode: 'insensitive' } } },
              { employee: { lastName: { contains: search, mode: 'insensitive' } } },
              { employee: { employeeCode: { contains: search, mode: 'insensitive' } } },
              { project: { code: { contains: search, mode: 'insensitive' } } },
              { project: { name: { contains: search, mode: 'insensitive' } } },
            ],
          }
        : {},
    ],
  };

  // One approval item = one employee's lines on one project for one week.
  const [groups, allGroups] = await Promise.all([
    prisma.timesheetEntry.groupBy({
      by: ['weekId', 'projectId'],
      where,
      // Newest weeks first across pages (a group's entries all fall in one week).
      orderBy: [{ _max: { date: 'desc' } }, { weekId: 'asc' }, { projectId: 'asc' }],
      skip: (page - 1) * limit,
      take: limit,
    }),
    prisma.timesheetEntry.groupBy({ by: ['weekId', 'projectId'], where }),
  ]);

  if (groups.length === 0) return { items: [], meta: buildPaginationMeta(page, limit, allGroups.length) };

  const entries = await prisma.timesheetEntry.findMany({
    where: { AND: [where, { OR: groups.map((group) => ({ weekId: group.weekId, projectId: group.projectId })) }] },
    select: {
      ...ENTRY_SELECT,
      weekId: true,
      week: {
        select: {
          weekStart: true,
          submittedAt: true,
          employee: { select: { ...PERSON_SELECT, department: { select: { id: true, name: true } } } },
        },
      },
    },
    orderBy: [{ date: 'asc' }],
  });

  const items = groups.map((group) => {
    const own = entries.filter((entry) => entry.weekId === group.weekId && entry.projectId === group.projectId);
    const first = own[0];
    const totals = emptyTotals();
    for (const entry of own) addToTotals(totals, entry.billingType, entry.minutes);
    return {
      weekId: group.weekId,
      projectId: group.projectId,
      weekStart: first ? toDateInputValue(first.week.weekStart) : null,
      submittedAt: first?.week.submittedAt ?? null,
      employee: first?.week.employee ?? null,
      project: first?.project ?? null,
      status: weekStatusOf(own.map((entry) => entry.status)),
      totals,
      lines: toLines(own),
    };
  });

  // Newest weeks first, then by employee, regardless of how ids sort.
  items.sort(
    (left, right) =>
      (right.weekStart ?? '').localeCompare(left.weekStart ?? '') ||
      (left.employee?.firstName ?? '').localeCompare(right.employee?.firstName ?? '') ||
      (left.project?.code ?? '').localeCompare(right.project?.code ?? ''),
  );

  return { items, meta: buildPaginationMeta(page, limit, allGroups.length) };
}

export async function decideTimesheet(payload: DecideTimesheetBody, user: AuthUser, meta: RequestMeta) {
  const approveAny = hasPermission(user.role, PERMISSIONS.TIMESHEET_APPROVE_ANY);
  const approved = payload.action === 'APPROVE';
  const now = new Date();

  const unique = [...new Map(payload.items.map((item) => [`${item.weekId}|${item.projectId}`, item])).values()];

  const targets = await Promise.all(
    unique.map(async (item) => {
      const [week, project, submitted] = await Promise.all([
        prisma.timesheetWeek.findUnique({ where: { id: item.weekId }, select: { employeeId: true, weekStart: true } }),
        prisma.project.findUnique({ where: { id: item.projectId }, select: { code: true, managerId: true } }),
        prisma.timesheetEntry.aggregate({
          where: { weekId: item.weekId, projectId: item.projectId, status: 'SUBMITTED' },
          _sum: { minutes: true },
          _count: true,
        }),
      ]);
      if (!week || !project) throw ApiError.notFound('Timesheet not found');

      const isOwn = week.employeeId === user.employeeId;
      const isManager = project.managerId === user.employeeId;
      if (!approveAny && (!isManager || isOwn)) {
        throw ApiError.forbidden(
          isOwn ? 'You cannot approve your own time; HR approves it.' : `You do not manage project ${project.code}.`,
        );
      }
      if (submitted._count === 0) {
        throw ApiError.conflict(`Nothing on ${project.code} for the week of ${toDateInputValue(week.weekStart)} is waiting for approval.`);
      }
      return { ...item, ...week, project, minutes: submitted._sum.minutes ?? 0 };
    }),
  );

  await prisma.$transaction(
    targets.map((target) =>
      prisma.timesheetEntry.updateMany({
        where: { weekId: target.weekId, projectId: target.projectId, status: 'SUBMITTED' },
        data: {
          status: approved ? 'APPROVED' : 'REJECTED',
          decidedById: user.id,
          decidedAt: now,
          decisionNote: payload.note ?? null,
        },
      }),
    ),
  );

  await Promise.all(
    targets.map(async (target) => {
      const weekStart = toDateInputValue(target.weekStart);
      const hours = (target.minutes / 60).toFixed(2).replace(/\.?0+$/, '');
      await notifyEmployee(target.employeeId, {
        type: approved ? 'SUCCESS' : 'WARNING',
        title: approved ? 'Timesheet approved' : 'Timesheet rejected',
        message: approved
          ? `Your ${hours} h on ${target.project.code} for the week of ${weekStart} were approved.`
          : `Your ${hours} h on ${target.project.code} for the week of ${weekStart} were rejected: ${payload.note ?? ''}`.trim(),
        link: `/timesheets/projects?weekOf=${weekStart}`,
        entityType: 'TimesheetWeek',
        entityId: target.weekId,
      });
      await recordAudit({
        userId: user.id,
        userEmail: user.email,
        action: approved ? AuditAction.TIMESHEET_APPROVE : AuditAction.TIMESHEET_REJECT,
        entity: 'TimesheetWeek',
        entityId: target.weekId,
        meta,
        newValue: { project: target.project.code, weekStart, minutes: target.minutes, note: payload.note ?? null },
      });
    }),
  );

  return { updated: targets.length, status: approved ? 'APPROVED' : 'REJECTED' };
}
