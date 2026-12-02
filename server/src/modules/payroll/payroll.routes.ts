import { Router } from 'express';
import { PERMISSIONS } from '../../config/rbac';
import { authenticate } from '../../middleware/auth.middleware';
import { requirePermission } from '../../middleware/rbac.middleware';
import { validate } from '../../middleware/validate.middleware';
import {
  createSalaryStructureController,
  deleteSalaryStructureController,
  getPayslipController,
  getPayslipPrintController,
  getPayslipPrintSheetController,
  getSalaryStructureController,
  listPayrollRunsController,
  listPayslipsController,
  listSalaryStructuresController,
  lockPayrollRunController,
  previewStatutoryController,
  processPayrollController,
  updateSalaryStructureController,
} from './payroll.controller';
import {
  createSalaryStructureSchema,
  listPayrollRunsQuerySchema,
  listPayslipsQuerySchema,
  listSalaryStructuresQuerySchema,
  payrollIdParamSchema,
  payslipPrintSheetQuerySchema,
  processPayrollSchema,
  statutoryPreviewSchema,
  updateSalaryStructureSchema,
} from './payroll.validator';

export const payrollRouter = Router();

payrollRouter.use(authenticate);

payrollRouter.get(
  '/salary-structures',
  validate({ query: listSalaryStructuresQuerySchema }),
  listSalaryStructuresController,
);

payrollRouter.get(
  '/salary-structures/:id',
  validate({ params: payrollIdParamSchema }),
  getSalaryStructureController,
);

payrollRouter.post(
  '/salary-structures',
  requirePermission(PERMISSIONS.SALARY_MANAGE),
  validate({ body: createSalaryStructureSchema }),
  createSalaryStructureController,
);

payrollRouter.post(
  '/salary-structures/preview-statutory',
  requirePermission(PERMISSIONS.SALARY_MANAGE),
  validate({ body: statutoryPreviewSchema }),
  previewStatutoryController,
);

payrollRouter.patch(
  '/salary-structures/:id',
  requirePermission(PERMISSIONS.SALARY_MANAGE),
  validate({ params: payrollIdParamSchema, body: updateSalaryStructureSchema }),
  updateSalaryStructureController,
);

payrollRouter.delete(
  '/salary-structures/:id',
  requirePermission(PERMISSIONS.SALARY_MANAGE),
  validate({ params: payrollIdParamSchema }),
  deleteSalaryStructureController,
);

payrollRouter.get(
  '/runs',
  requirePermission(PERMISSIONS.PAYROLL_READ),
  validate({ query: listPayrollRunsQuerySchema }),
  listPayrollRunsController,
);

payrollRouter.post(
  '/runs/process',
  requirePermission(PERMISSIONS.PAYROLL_PROCESS),
  validate({ body: processPayrollSchema }),
  processPayrollController,
);

payrollRouter.post(
  '/runs/:id/lock',
  requirePermission(PERMISSIONS.PAYROLL_LOCK),
  validate({ params: payrollIdParamSchema }),
  lockPayrollRunController,
);

payrollRouter.get(
  '/payslips',
  validate({ query: listPayslipsQuerySchema }),
  listPayslipsController,
);

payrollRouter.get(
  '/payslips/print-sheet',
  requirePermission(PERMISSIONS.PAYSLIP_READ_ANY),
  validate({ query: payslipPrintSheetQuerySchema }),
  getPayslipPrintSheetController,
);

payrollRouter.get(
  '/payslips/:id/print',
  validate({ params: payrollIdParamSchema }),
  getPayslipPrintController,
);

payrollRouter.get(
  '/payslips/:id',
  validate({ params: payrollIdParamSchema }),
  getPayslipController,
);