import { Router } from 'express';
import { PERMISSIONS } from '../../config/rbac';
import { authenticate } from '../../middleware/auth.middleware';
import { requirePermission } from '../../middleware/rbac.middleware';
import { validate } from '../../middleware/validate.middleware';
import {
  createProjectController,
  deleteProjectController,
  getProjectController,
  listProjectsController,
  myProjectsController,
  removeMembersController,
  updateProjectController,
  upsertMembersController,
} from './projects.controller';
import {
  createProjectSchema,
  listProjectsQuerySchema,
  projectIdParamSchema,
  removeMembersSchema,
  updateProjectSchema,
  upsertMembersSchema,
} from './projects.validator';

export const projectsRouter = Router();

projectsRouter.use(authenticate);

projectsRouter.get(
  '/',
  requirePermission(PERMISSIONS.PROJECT_READ, PERMISSIONS.PROJECT_MANAGE),
  validate({ query: listProjectsQuerySchema }),
  listProjectsController,
);

// Projects the signed-in employee logs time to, and the ones they manage.
projectsRouter.get(
  '/mine',
  requirePermission(PERMISSIONS.TIMESHEET_LOG_OWN, PERMISSIONS.TIMESHEET_APPROVE_PROJECT),
  myProjectsController,
);

projectsRouter.post('/', requirePermission(PERMISSIONS.PROJECT_MANAGE), validate({ body: createProjectSchema }), createProjectController);

projectsRouter.get(
  '/:id',
  requirePermission(PERMISSIONS.PROJECT_READ, PERMISSIONS.PROJECT_MANAGE),
  validate({ params: projectIdParamSchema }),
  getProjectController,
);

projectsRouter.patch(
  '/:id',
  requirePermission(PERMISSIONS.PROJECT_MANAGE),
  validate({ params: projectIdParamSchema, body: updateProjectSchema }),
  updateProjectController,
);

projectsRouter.delete(
  '/:id',
  requirePermission(PERMISSIONS.PROJECT_MANAGE),
  validate({ params: projectIdParamSchema }),
  deleteProjectController,
);

projectsRouter.post(
  '/:id/members',
  requirePermission(PERMISSIONS.PROJECT_MANAGE),
  validate({ params: projectIdParamSchema, body: upsertMembersSchema }),
  upsertMembersController,
);

projectsRouter.delete(
  '/:id/members',
  requirePermission(PERMISSIONS.PROJECT_MANAGE),
  validate({ params: projectIdParamSchema, body: removeMembersSchema }),
  removeMembersController,
);
