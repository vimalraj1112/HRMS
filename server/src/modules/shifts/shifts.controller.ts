import type { Request, Response } from 'express';
import { resolveEmployeeScope } from '../../middleware/rbac.middleware';
import { getRequestMeta } from '../../services/audit.service';
import { ApiError } from '../../utils/ApiError';
import { sendCreated, sendPaginated, sendSuccess } from '../../utils/apiResponse';
import { getParams, getQuery } from '../../utils/request';
import * as shiftsService from './shifts.service';
import type { AssignShiftBody, CreateShiftBody, RosterQuery, UpdateShiftBody } from './shifts.validator';

function actorOf(req: Request): shiftsService.Actor {
  if (!req.user) throw ApiError.unauthorized();
  return { id: req.user.id, email: req.user.email };
}

export async function listShiftsController(req: Request, res: Response): Promise<void> {
  const { includeInactive } = getQuery<{ includeInactive: boolean }>(req);
  sendSuccess(res, await shiftsService.listShifts(includeInactive), 'Shifts retrieved');
}

export async function myShiftController(req: Request, res: Response): Promise<void> {
  sendSuccess(res, await shiftsService.myShift(req.user?.employeeId ?? null), 'Your shift retrieved');
}

export async function rosterController(req: Request, res: Response): Promise<void> {
  const result = await shiftsService.roster(getQuery<RosterQuery>(req), await resolveEmployeeScope(req));
  sendPaginated(res, result.items, result.meta, 'Shift roster retrieved');
}

export async function listAssignmentsController(req: Request, res: Response): Promise<void> {
  const { employeeId } = getQuery<{ employeeId: string }>(req);
  sendSuccess(res, await shiftsService.listAssignments(employeeId, await resolveEmployeeScope(req)), 'Shift history retrieved');
}

export async function createShiftController(req: Request, res: Response): Promise<void> {
  const shift = await shiftsService.createShift(req.validated?.body as CreateShiftBody, actorOf(req), getRequestMeta(req));
  sendCreated(res, shift, 'Shift created');
}

export async function updateShiftController(req: Request, res: Response): Promise<void> {
  const { id } = getParams<{ id: string }>(req);
  const shift = await shiftsService.updateShift(id, req.validated?.body as UpdateShiftBody, actorOf(req), getRequestMeta(req));
  sendSuccess(res, shift, 'Shift updated');
}

export async function deleteShiftController(req: Request, res: Response): Promise<void> {
  const { id } = getParams<{ id: string }>(req);
  sendSuccess(res, await shiftsService.deleteShift(id, actorOf(req), getRequestMeta(req)), 'Shift removed');
}

export async function assignShiftController(req: Request, res: Response): Promise<void> {
  const result = await shiftsService.assignShift(req.validated?.body as AssignShiftBody, actorOf(req), getRequestMeta(req));
  sendSuccess(res, result, 'Shift assigned');
}
