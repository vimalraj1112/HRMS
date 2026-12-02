import { Router } from 'express';
import { PERMISSIONS } from '../../config/rbac';
import { authenticate } from '../../middleware/auth.middleware';
import { requirePermission } from '../../middleware/rbac.middleware';
import { validate } from '../../middleware/validate.middleware';
import {
  attendanceSummaryController,
  clockInController,
  clockOutController,
  correctAttendanceController,
  listAttendanceController,
  listMyAttendanceController,
  listTeamAttendanceController,
  markAttendanceController,
  myTodayController,
} from './attendance.controller';
import {
  attendanceIdParamSchema,
  attendanceSummaryQuerySchema,
  clockInSchema,
  clockOutSchema,
  correctAttendanceSchema,
  listAttendanceQuerySchema,
  markAttendanceSchema,
} from './attendance.validator';

export const attendanceRouter = Router();

attendanceRouter.use(authenticate);

attendanceRouter.get(
  '/my',
  requirePermission(PERMISSIONS.ATTENDANCE_READ_OWN),
  validate({ query: listAttendanceQuerySchema }),
  listMyAttendanceController,
);

attendanceRouter.get('/my/today', requirePermission(PERMISSIONS.ATTENDANCE_MARK), myTodayController);

attendanceRouter.post(
  '/clock-in',
  requirePermission(PERMISSIONS.ATTENDANCE_MARK),
  validate({ body: clockInSchema }),
  clockInController,
);

attendanceRouter.post(
  '/clock-out',
  requirePermission(PERMISSIONS.ATTENDANCE_MARK),
  validate({ body: clockOutSchema }),
  clockOutController,
);

attendanceRouter.get(
  '/team',
  requirePermission(PERMISSIONS.ATTENDANCE_READ_TEAM, PERMISSIONS.ATTENDANCE_READ_ANY),
  validate({ query: listAttendanceQuerySchema }),
  listTeamAttendanceController,
);

attendanceRouter.get(
  '/summary',
  requirePermission(
    PERMISSIONS.ATTENDANCE_READ_OWN,
    PERMISSIONS.ATTENDANCE_READ_TEAM,
    PERMISSIONS.ATTENDANCE_READ_ANY,
  ),
  validate({ query: attendanceSummaryQuerySchema }),
  attendanceSummaryController,
);

attendanceRouter.get(
  '/',
  requirePermission(
    PERMISSIONS.ATTENDANCE_READ_OWN,
    PERMISSIONS.ATTENDANCE_READ_TEAM,
    PERMISSIONS.ATTENDANCE_READ_ANY,
  ),
  validate({ query: listAttendanceQuerySchema }),
  listAttendanceController,
);

attendanceRouter.post(
  '/',
  requirePermission(PERMISSIONS.ATTENDANCE_MARK, PERMISSIONS.ATTENDANCE_CORRECT),
  validate({ body: markAttendanceSchema }),
  markAttendanceController,
);

attendanceRouter.patch(
  '/:id',
  requirePermission(PERMISSIONS.ATTENDANCE_CORRECT),
  validate({ params: attendanceIdParamSchema, body: correctAttendanceSchema }),
  correctAttendanceController,
);
