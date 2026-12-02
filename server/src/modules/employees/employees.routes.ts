import { Router, type Request, type Response } from 'express';
import { z } from 'zod';
import { getRequestMeta } from '../../services/audit.service';
import { ApiError } from '../../utils/ApiError';
import { buildLetter, type LetterType } from './letters';
import { PERMISSIONS } from '../../config/rbac';
import { authenticate } from '../../middleware/auth.middleware';
import { requirePermission } from '../../middleware/rbac.middleware';
import { validate } from '../../middleware/validate.middleware';
import {
  changeStatusController,
  createEmployeeController,
  deleteEmployeeController,
  getEmployeeController,
  listEmployeesController,
  updateEmployeeController,
} from './employees.controller';
import {
  changeEmployeeStatusSchema,
  createEmployeeSchema,
  employeeIdParamSchema,
  listEmployeesQuerySchema,
  updateEmployeeSchema,
} from './employees.validator';

export const employeesRouter = Router();

employeesRouter.use(authenticate);

employeesRouter.get(
  '/',
  requirePermission(PERMISSIONS.EMPLOYEE_READ_ANY, PERMISSIONS.EMPLOYEE_READ_TEAM, PERMISSIONS.EMPLOYEE_READ_OWN),
  validate({ query: listEmployeesQuerySchema }),
  listEmployeesController,
);

employeesRouter.post(
  '/',
  requirePermission(PERMISSIONS.EMPLOYEE_CREATE),
  validate({ body: createEmployeeSchema }),
  createEmployeeController,
);

employeesRouter.get('/:id', validate({ params: employeeIdParamSchema }), getEmployeeController);

employeesRouter.patch(
  '/:id',
  validate({ params: employeeIdParamSchema, body: updateEmployeeSchema }),
  updateEmployeeController,
);

employeesRouter.patch(
  '/:id/status',
  requirePermission(PERMISSIONS.EMPLOYEE_STATUS),
  validate({ params: employeeIdParamSchema, body: changeEmployeeStatusSchema }),
  changeStatusController,
);

employeesRouter.delete(
  '/:id',
  requirePermission(PERMISSIONS.EMPLOYEE_DELETE),
  validate({ params: employeeIdParamSchema }),
  deleteEmployeeController,
);

// Employment, experience and relieving letters as PDF (HR).
employeesRouter.get(
  '/:id/letters/:type',
  requirePermission(PERMISSIONS.CHECKLIST_MANAGE),
  validate({ params: z.object({ id: z.string().uuid(), type: z.enum(['employment', 'experience', 'relieving']) }) }),
  async (req: Request, res: Response) => {
    if (!req.user) throw ApiError.unauthorized();
    const { id, type } = req.params as { id: string; type: LetterType };
    const letter = await buildLetter(id, type, { id: req.user.id, email: req.user.email }, getRequestMeta(req));
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${letter.filename}"`);
    res.send(letter.buffer);
  },
);
