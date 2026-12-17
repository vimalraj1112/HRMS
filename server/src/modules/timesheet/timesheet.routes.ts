import { Router } from 'express';
import { PERMISSIONS } from '../../config/rbac';
import { authenticate } from '../../middleware/auth.middleware';
import { requirePermission } from '../../middleware/rbac.middleware';
import { validate } from '../../middleware/validate.middleware';
import {
  decideTimesheetController,
  getTimesheetWeekController,
  listTimesheetApprovalsController,
  saveTimesheetWeekController,
  submitTimesheetWeekController,
  weeklyTimesheetsController,
} from './timesheet.controller';
import {
  decideTimesheetSchema,
  saveTimesheetWeekSchema,
  submitTimesheetWeekSchema,
  timesheetApprovalsQuerySchema,
  timesheetWeekQuerySchema,
  weeklyTimesheetQuerySchema,
} from './timesheet.validator';

export const timesheetRouter = Router();

timesheetRouter.use(authenticate);

timesheetRouter.get(
  '/week',
  requirePermission(
    PERMISSIONS.TIMESHEET_READ_OWN,
    PERMISSIONS.TIMESHEET_READ_TEAM,
    PERMISSIONS.TIMESHEET_READ_ANY,
  ),
  validate({ query: weeklyTimesheetQuerySchema }),
  weeklyTimesheetsController,
);

/* Project timesheets: the weekly grid of hours per project. */

timesheetRouter.get(
  '/entries/week',
  requirePermission(
    PERMISSIONS.TIMESHEET_LOG_OWN,
    PERMISSIONS.TIMESHEET_READ_TEAM,
    PERMISSIONS.TIMESHEET_READ_ANY,
    PERMISSIONS.TIMESHEET_APPROVE_ANY,
  ),
  validate({ query: timesheetWeekQuerySchema }),
  getTimesheetWeekController,
);

timesheetRouter.put(
  '/entries/week',
  requirePermission(PERMISSIONS.TIMESHEET_LOG_OWN),
  validate({ body: saveTimesheetWeekSchema }),
  saveTimesheetWeekController,
);

timesheetRouter.post(
  '/entries/week/submit',
  requirePermission(PERMISSIONS.TIMESHEET_LOG_OWN),
  validate({ body: submitTimesheetWeekSchema }),
  submitTimesheetWeekController,
);

timesheetRouter.get(
  '/approvals',
  requirePermission(PERMISSIONS.TIMESHEET_APPROVE_PROJECT, PERMISSIONS.TIMESHEET_APPROVE_ANY),
  validate({ query: timesheetApprovalsQuerySchema }),
  listTimesheetApprovalsController,
);

timesheetRouter.post(
  '/approvals/decide',
  requirePermission(PERMISSIONS.TIMESHEET_APPROVE_PROJECT, PERMISSIONS.TIMESHEET_APPROVE_ANY),
  validate({ body: decideTimesheetSchema }),
  decideTimesheetController,
);
