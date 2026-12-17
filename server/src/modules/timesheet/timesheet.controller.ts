import type { Request, Response } from 'express';
import { resolveEmployeeScope } from '../../middleware/rbac.middleware';
import { getRequestMeta } from '../../services/audit.service';
import type { AuthUser } from '../../types/auth';
import { ApiError } from '../../utils/ApiError';
import { sendPaginated, sendSuccess } from '../../utils/apiResponse';
import { getQuery } from '../../utils/request';
import * as entriesService from './timesheet-entries.service';
import * as timesheetService from './timesheet.service';
import type {
  DecideTimesheetBody,
  SaveTimesheetWeekBody,
  SubmitTimesheetWeekBody,
  TimesheetApprovalsQuery,
  TimesheetWeekQuery,
  WeeklyTimesheetQuery,
} from './timesheet.validator';

export async function weeklyTimesheetsController(req: Request, res: Response): Promise<void> {
  const scope = await resolveEmployeeScope(req);
  const result = await timesheetService.listWeeklyTimesheets(
    getQuery<WeeklyTimesheetQuery>(req),
    scope,
  );
  sendSuccess(res, result, 'Weekly timesheets retrieved');
}

/* ───────────────────────────── Project timesheets ───────────────────────────── */

const actorOf = (req: Request) => ({ id: req.user?.id ?? '', email: req.user?.email ?? '' });

/** Save and submit act on one's own timesheet only. */
function ownEmployeeId(req: Request): string {
  const employeeId = req.user?.employeeId;
  if (!employeeId) throw ApiError.unprocessable('Your account is not linked to an employee record, so it has no timesheet.');
  return employeeId;
}

export async function getTimesheetWeekController(req: Request, res: Response): Promise<void> {
  const query = getQuery<TimesheetWeekQuery>(req);
  const employeeId = await entriesService.resolveTimesheetEmployee(req, query.employeeId);
  sendSuccess(res, await entriesService.getTimesheetWeek(employeeId, query.weekOf), 'Timesheet retrieved');
}

export async function saveTimesheetWeekController(req: Request, res: Response): Promise<void> {
  const week = await entriesService.saveTimesheetWeek(
    ownEmployeeId(req),
    req.validated?.body as SaveTimesheetWeekBody,
    actorOf(req),
    getRequestMeta(req),
  );
  sendSuccess(res, week, 'Timesheet saved');
}

export async function submitTimesheetWeekController(req: Request, res: Response): Promise<void> {
  const week = await entriesService.submitTimesheetWeek(
    ownEmployeeId(req),
    req.validated?.body as SubmitTimesheetWeekBody,
    actorOf(req),
    getRequestMeta(req),
  );
  sendSuccess(res, week, 'Timesheet submitted for approval');
}

export async function listTimesheetApprovalsController(req: Request, res: Response): Promise<void> {
  const { items, meta } = await entriesService.listTimesheetApprovals(
    getQuery<TimesheetApprovalsQuery>(req),
    req.user as AuthUser,
  );
  sendPaginated(res, items, meta, 'Timesheet approvals retrieved');
}

export async function decideTimesheetController(req: Request, res: Response): Promise<void> {
  const body = req.validated?.body as DecideTimesheetBody;
  const result = await entriesService.decideTimesheet(body, req.user as AuthUser, getRequestMeta(req));
  sendSuccess(res, result, body.action === 'APPROVE' ? 'Timesheet approved' : 'Timesheet rejected');
}
