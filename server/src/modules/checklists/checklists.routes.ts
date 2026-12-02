import { Router, type Request, type Response } from 'express';
import { PERMISSIONS } from '../../config/rbac';
import { authenticate } from '../../middleware/auth.middleware';
import { requirePermission, resolveEmployeeScope } from '../../middleware/rbac.middleware';
import { validate } from '../../middleware/validate.middleware';
import { getRequestMeta } from '../../services/audit.service';
import { ApiError } from '../../utils/ApiError';
import { sendCreated, sendSuccess } from '../../utils/apiResponse';
import { getParams, getQuery } from '../../utils/request';
import * as checklists from './checklists.service';
import {
  checklistIdSchema,
  listChecklistsQuerySchema,
  startExitSchema,
  startOnboardingSchema,
  updateTaskSchema,
  updateTemplateSchema,
  type ListChecklistsQuery,
  type StartExitBody,
  type UpdateTaskBody,
  type UpdateTemplateBody,
} from './checklists.validator';

function actorOf(req: Request): checklists.Actor {
  if (!req.user) throw ApiError.unauthorized();
  return { id: req.user.id, email: req.user.email, role: req.user.role, employeeId: req.user.employeeId };
}

/** Onboarding and exit checklists. Who may tick a task is checked per task owner in the service. */
export const checklistsRouter = Router();
const manage = requirePermission(PERMISSIONS.CHECKLIST_MANAGE);

checklistsRouter.use(authenticate);

checklistsRouter.get('/templates', manage, async (_req: Request, res: Response) => {
  sendSuccess(res, await checklists.listTemplates(), 'Templates retrieved');
});

checklistsRouter.put('/templates/:id', manage, validate({ params: checklistIdSchema, body: updateTemplateSchema }), async (req: Request, res: Response) => {
  const { id } = getParams<{ id: string }>(req);
  sendSuccess(res, await checklists.updateTemplate(id, req.validated?.body as UpdateTemplateBody, actorOf(req), getRequestMeta(req)), 'Template saved');
});

checklistsRouter.get('/tasks/my', async (req: Request, res: Response) => {
  sendSuccess(res, await checklists.myTasks(actorOf(req)), 'Your tasks retrieved');
});

checklistsRouter.patch('/tasks/:id', validate({ params: checklistIdSchema, body: updateTaskSchema }), async (req: Request, res: Response) => {
  const { id } = getParams<{ id: string }>(req);
  sendSuccess(res, await checklists.updateTask(id, req.validated?.body as UpdateTaskBody, actorOf(req), getRequestMeta(req)), 'Task updated');
});

checklistsRouter.get('/', validate({ query: listChecklistsQuerySchema }), async (req: Request, res: Response) => {
  sendSuccess(res, await checklists.listChecklists(getQuery<ListChecklistsQuery>(req), await resolveEmployeeScope(req)), 'Checklists retrieved');
});

checklistsRouter.post('/onboarding', manage, validate({ body: startOnboardingSchema }), async (req: Request, res: Response) => {
  const { employeeId } = req.validated?.body as { employeeId: string };
  sendCreated(res, await checklists.startOnboarding(employeeId, actorOf(req)), 'Onboarding started');
});

checklistsRouter.post('/exit', manage, validate({ body: startExitSchema }), async (req: Request, res: Response) => {
  sendCreated(res, await checklists.startExit(req.validated?.body as StartExitBody, actorOf(req), getRequestMeta(req)), 'Exit started');
});

checklistsRouter.get('/:id', validate({ params: checklistIdSchema }), async (req: Request, res: Response) => {
  const { id } = getParams<{ id: string }>(req);
  sendSuccess(res, await checklists.getChecklist(id, await resolveEmployeeScope(req), actorOf(req)), 'Checklist retrieved');
});

checklistsRouter.post('/:id/cancel', manage, validate({ params: checklistIdSchema }), async (req: Request, res: Response) => {
  const { id } = getParams<{ id: string }>(req);
  sendSuccess(res, await checklists.cancelChecklist(id, actorOf(req), getRequestMeta(req)), 'Checklist cancelled');
});
