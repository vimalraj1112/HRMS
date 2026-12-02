import { prisma } from '../../config/prisma';
import { PERMISSIONS } from '../../config/rbac';
import { toDateInputValue } from '../../utils/workdays';
import { createSalaryStructure } from '../payroll/payroll.service';
import type { CommitOutcome, ImportDefinition, RowResult } from './imports.types';
import { date, number, text } from './sheet';

interface SalaryRow {
  employeeId: string;
  effectiveFrom: string;
  basicSalary: number;
  hra: number;
  transportAllowance: number;
  medicalAllowance: number;
  otherAllowance: number;
  otherDeduction: number;
}

const AMOUNTS = [
  { key: 'hra', label: 'HRA' },
  { key: 'transportAllowance', label: 'Transport' },
  { key: 'medicalAllowance', label: 'Medical' },
  { key: 'otherAllowance', label: 'Other allowance' },
  { key: 'otherDeduction', label: 'Other deduction' },
] as const;

export const salaryImport: ImportDefinition<SalaryRow> = {
  type: 'salary-structures',
  title: 'Salary structures',
  description: 'Load monthly pay for many employees. PF, ESI, professional tax and TDS are calculated automatically.',
  permission: PERMISSIONS.SALARY_MANAGE,
  columns: [
    { key: 'employeeCode', header: 'Employee code', required: true, aliases: ['Emp code', 'Emp ID', 'Employee ID'], format: 'An existing employee code', example: 'SL0008' },
    { key: 'effectiveFrom', header: 'Effective from', required: true, aliases: ['Effective date', 'From'], format: 'DD-MM-YYYY; after the employee’s current structure', example: '01-01-2027' },
    { key: 'basicSalary', header: 'Basic', required: true, aliases: ['Basic salary'], format: 'Monthly amount in rupees', example: '30000' },
    { key: 'hra', header: 'HRA', format: 'Monthly amount (default 0)', example: '12000' },
    { key: 'transportAllowance', header: 'Transport', aliases: ['Transport allowance', 'Conveyance'], format: 'Monthly amount (default 0)', example: '1600' },
    { key: 'medicalAllowance', header: 'Medical', aliases: ['Medical allowance'], format: 'Monthly amount (default 0)', example: '1250' },
    { key: 'otherAllowance', header: 'Other allowance', aliases: ['Special allowance', 'Other'], format: 'Monthly amount (default 0)', example: '5150' },
    { key: 'otherDeduction', header: 'Other deduction', format: 'Monthly amount (default 0), on top of statutory deductions', example: '0' },
  ],
  options: [],
  notes: ['Each new structure closes the employee’s current one the day before it starts.', 'One structure per employee per file.'],

  async prepare(rows) {
    const employees = await prisma.employee.findMany({ select: { id: true, employeeCode: true, status: true } });
    const byCode = new Map(employees.map((employee) => [employee.employeeCode.toUpperCase(), employee]));
    const ids = [...new Set(rows.map((row) => byCode.get(String(text(row.cells.employeeCode) ?? '').toUpperCase())?.id).filter(Boolean))] as string[];
    const latest = await prisma.salaryStructure.findMany({
      where: { employeeId: { in: ids } },
      select: { employeeId: true, effectiveFrom: true },
      orderBy: { effectiveFrom: 'desc' },
    });
    const latestByEmployee = new Map<string, Date>();
    for (const row of latest) if (!latestByEmployee.has(row.employeeId)) latestByEmployee.set(row.employeeId, row.effectiveFrom);
    const seen = new Map<string, number>();

    return rows.map((input): RowResult<SalaryRow> => {
      const values = Object.fromEntries(Object.entries(input.cells).map(([key, value]) => [key, text(value) ?? '']));
      const errors: string[] = [];
      const employee = values.employeeCode ? byCode.get(values.employeeCode.toUpperCase()) : undefined;
      if (!values.employeeCode) errors.push('Employee code is required');
      else if (!employee) errors.push(`No employee with code ${values.employeeCode}`);
      else if (employee.status === 'TERMINATED') errors.push('This employee has been terminated');
      if (employee) {
        if (seen.has(employee.id)) errors.push('This employee appears more than once in the file');
        seen.set(employee.id, input.row);
      }

      const effectiveFrom = date(input.cells.effectiveFrom);
      if (effectiveFrom === undefined) errors.push('Effective from is required');
      else if (effectiveFrom === null) errors.push(`Effective from "${values.effectiveFrom}" is not a date (use DD-MM-YYYY)`);
      const current = employee ? latestByEmployee.get(employee.id) : undefined;
      if (effectiveFrom && current && toDateInputValue(current) >= effectiveFrom) {
        errors.push(`Must start after the current structure (from ${toDateInputValue(current)})`);
      }

      const basic = number(input.cells.basicSalary);
      if (basic === undefined) errors.push('Basic is required');
      else if (basic === null || basic <= 0) errors.push('Basic must be a positive amount');

      const amounts: Record<string, number> = {};
      for (const { key, label } of AMOUNTS) {
        const value = number(input.cells[key]);
        if (value === null || (value !== undefined && value < 0)) errors.push(`${label} must be zero or a positive amount`);
        amounts[key] = value ?? 0;
      }

      const ok = errors.length === 0 && employee && effectiveFrom && typeof basic === 'number';
      return {
        row: input.row,
        values,
        errors,
        warnings: [],
        action: ok ? 'create' : 'skip',
        ...(ok
          ? {
              data: {
                employeeId: employee.id,
                effectiveFrom,
                basicSalary: basic,
                hra: amounts.hra ?? 0,
                transportAllowance: amounts.transportAllowance ?? 0,
                medicalAllowance: amounts.medicalAllowance ?? 0,
                otherAllowance: amounts.otherAllowance ?? 0,
                otherDeduction: amounts.otherDeduction ?? 0,
              },
            }
          : {}),
      };
    });
  },

  async commit(rows, _options, actor, meta) {
    const outcomes: CommitOutcome[] = [];
    for (const row of rows) {
      if (!row.data) continue;
      try {
        const structure = await createSalaryStructure(
          { ...row.data, pf: 0, esi: 0, professionalTax: 0, tds: 0, autoStatutory: true, isActive: true },
          actor,
          meta,
        );
        outcomes.push({ row: row.row, status: 'created', message: `Net ${structure.netSalary.toFixed(2)} a month` });
      } catch (error) {
        outcomes.push({ row: row.row, status: 'failed', message: error instanceof Error ? error.message : 'Could not create the structure' });
      }
    }
    return outcomes;
  },
};
