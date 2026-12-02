import { Router } from 'express';
import { z } from 'zod';
import { PERMISSIONS } from '../../config/rbac';
import { authenticate } from '../../middleware/auth.middleware';
import { requirePermission } from '../../middleware/rbac.middleware';
import { validate } from '../../middleware/validate.middleware';
import {
  createSalaryStructureController,
  exportFileController,
  exportSummaryController,
  tdsStatementController,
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

const exportParams = z.object({ id: z.string().uuid(), kind: z.enum(['bank', 'register', 'ecr', 'esi']) });
const tdsQuery = z.object({ financialYear: z.coerce.number().int().min(2000).max(2100) });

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

// ── Exports (bank file, register, PF ECR, ESI, annual TDS) ─────────
payrollRouter.get('/runs/:id/exports', requirePermission(PERMISSIONS.PAYROLL_READ), validate({ params: payrollIdParamSchema }), exportSummaryController);
payrollRouter.get('/runs/:id/exports/:kind', requirePermission(PERMISSIONS.PAYROLL_READ), validate({ params: exportParams }), exportFileController);
payrollRouter.get('/tds-statement', requirePermission(PERMISSIONS.PAYROLL_READ), validate({ query: tdsQuery }), tdsStatementController);
