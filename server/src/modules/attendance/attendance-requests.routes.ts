import { Router, type Request, type Response } from 'express';
import { PERMISSIONS } from '../../config/rbac';
import { authenticate } from '../../middleware/auth.middleware';
import { requirePermission } from '../../middleware/rbac.middleware';
import { validate } from '../../middleware/validate.middleware';
import { getRequestMeta } from '../../services/audit.service';
import { ApiError } from '../../utils/ApiError';
import { sendCreated, sendPaginated, sendSuccess } from '../../utils/apiResponse';
import { getParams, getQuery } from '../../utils/request';
import * as requests from './attendance-requests.service';
import {
  attendanceRequestIdSchema,
  createAttendanceRequestSchema,
  decideAttendanceRequestSchema,
  listAttendanceRequestsQuerySchema,
  type CreateAttendanceRequestBody,
  type DecideAttendanceRequestBody,
  type ListAttendanceRequestsQuery,
} from './attendance-requests.validator';

function actorOf(req: Request): requests.Actor {
  if (!req.user) throw ApiError.unauthorized();
  return { id: req.user.id, email: req.user.email, role: req.user.role, employeeId: req.user.employeeId };
}

/** Attendance correction requests: employees ask, their manager or HR decides. */
export const attendanceRequestsRouter = Router();
attendanceRouterSetup();

function attendanceRouterSetup() {
  const router = attendanceRequestsRouter;
  const canDecide = requirePermission(PERMISSIONS.ATTENDANCE_CORRECT, PERMISSIONS.ATTENDANCE_READ_TEAM);
  router.use(authenticate);

  router.post('/', requirePermission(PERMISSIONS.ATTENDANCE_MARK), validate({ body: createAttendanceRequestSchema }), async (req: Request, res: Response) => {
    sendCreated(res, await requests.createRequest(req.validated?.body as CreateAttendanceRequestBody, actorOf(req)), 'Correction requested');
  });

  router.get('/my', requirePermission(PERMISSIONS.ATTENDANCE_READ_OWN), validate({ query: listAttendanceRequestsQuerySchema }), async (req: Request, res: Response) => {
    const result = await requests.listMine(getQuery<ListAttendanceRequestsQuery>(req), actorOf(req));
    sendPaginated(res, result.items, result.meta, 'Your correction requests retrieved');
  });

  router.get('/inbox', canDecide, validate({ query: listAttendanceRequestsQuerySchema }), async (req: Request, res: Response) => {
    const result = await requests.listInbox(getQuery<ListAttendanceRequestsQuery>(req), actorOf(req));
    sendPaginated(res, result.items, result.meta, 'Correction requests retrieved');
  });

  router.post(
    '/:id/decision',
    canDecide,
    validate({ params: attendanceRequestIdSchema, body: decideAttendanceRequestSchema }),
    async (req: Request, res: Response) => {
      const { id } = getParams<{ id: string }>(req);
      sendSuccess(res, await requests.decide(id, req.validated?.body as DecideAttendanceRequestBody, actorOf(req), getRequestMeta(req)), 'Decision recorded');
    },
  );

  router.post('/:id/cancel', validate({ params: attendanceRequestIdSchema }), async (req: Request, res: Response) => {
    const { id } = getParams<{ id: string }>(req);
    sendSuccess(res, await requests.cancel(id, actorOf(req)), 'Request cancelled');
  });
}
