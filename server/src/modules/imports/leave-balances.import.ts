import { prisma } from '../../config/prisma';
import { PERMISSIONS } from '../../config/rbac';
import type { CommitOutcome, ImportDefinition, RowResult } from './imports.types';
import { number, text } from './sheet';

interface BalanceRow {
  employeeId: string;
  leaveTypeId: string;
  year: number;
  allocated: number;
  carriedForward?: number;
  used?: number;
  exists: boolean;
}

export const leaveBalancesImport: ImportDefinition<BalanceRow> = {
  type: 'leave-balances',
  title: 'Leave balances',
  description: 'Set opening balances, for example when moving to this system partway through the year.',
  permission: PERMISSIONS.LEAVE_BALANCE_MANAGE,
  columns: [
    { key: 'employeeCode', header: 'Employee code', required: true, aliases: ['Emp code', 'Emp ID', 'Employee ID'], format: 'An existing employee code', example: 'SL0008' },
    { key: 'leaveType', header: 'Leave type', required: true, aliases: ['Leave', 'Type'], format: 'Leave type code or name', example: 'CL' },
    { key: 'year', header: 'Year', format: 'Calendar year (default: this year)', example: String(new Date().getUTCFullYear()) },
    { key: 'allocated', header: 'Allocated', required: true, aliases: ['Entitlement', 'Quota', 'Days'], format: 'Days granted for the year', example: '12' },
    { key: 'carriedForward', header: 'Carried forward', aliases: ['Carry forward', 'CF'], format: 'Days brought from last year (optional)', example: '2' },
    { key: 'used', header: 'Already used', aliases: ['Used', 'Taken'], format: 'Days already taken before this system (optional)', example: '3' },
  ],
  options: [],
  notes: ['Existing balances are updated; pending requests are left as they are.'],

  async prepare(rows) {
    const [employees, leaveTypes] = await Promise.all([
      prisma.employee.findMany({ select: { id: true, employeeCode: true } }),
      prisma.leaveType.findMany({ select: { id: true, code: true, name: true } }),
    ]);
    const thisYear = new Date().getUTCFullYear();
    const employeeByCode = new Map(employees.map((employee) => [employee.employeeCode.toUpperCase(), employee.id]));

    const keys = new Map<string, number>();
    const draft = rows.map((input) => {
      const values = Object.fromEntries(Object.entries(input.cells).map(([key, value]) => [key, text(value) ?? '']));
      const errors: string[] = [];
      const warnings: string[] = [];

      const employeeId = values.employeeCode ? employeeByCode.get(values.employeeCode.toUpperCase()) : undefined;
      if (!values.employeeCode) errors.push('Employee code is required');
      else if (!employeeId) errors.push(`No employee with code ${values.employeeCode}`);

      const leaveType = values.leaveType
        ? leaveTypes.find((type) => type.code.toLowerCase() === values.leaveType?.toLowerCase() || type.name.toLowerCase() === values.leaveType?.toLowerCase())
        : undefined;
      if (!values.leaveType) errors.push('Leave type is required');
      else if (!leaveType) errors.push(`Leave type "${values.leaveType}" does not exist`);

      const yearValue = number(input.cells.year);
      const year = yearValue === undefined ? thisYear : yearValue;
      if (year === null || !Number.isInteger(year) || year < 2000 || year > 2100) errors.push('Year must be a four-digit year');

      const amount = (key: 'allocated' | 'carriedForward' | 'used', label: string, required: boolean) => {
        const value = number(input.cells[key]);
        if (value === undefined) {
          if (required) errors.push(`${label} is required`);
          return undefined;
        }
        if (value === null || value < 0 || value > 365) {
          errors.push(`${label} must be a number of days between 0 and 365`);
          return undefined;
        }
        return Math.round(value * 100) / 100;
      };
      const allocated = amount('allocated', 'Allocated', true);
      const carriedForward = amount('carriedForward', 'Carried forward', false);
      const used = amount('used', 'Already used', false);
      if (allocated !== undefined && used !== undefined && used > allocated + (carriedForward ?? 0)) {
        warnings.push('More days used than available; the balance will be negative');
      }

      if (employeeId && leaveType && typeof year === 'number') {
        const key = `${employeeId}:${leaveType.id}:${year}`;
        keys.set(key, keys.has(key) ? -1 : input.row);
      }

      return { input, values, errors, warnings, employeeId, leaveTypeId: leaveType?.id, year, allocated, carriedForward, used };
    });

    const existing = await prisma.leaveBalance.findMany({
      where: { OR: draft.filter((row) => row.employeeId && row.leaveTypeId).map((row) => ({ employeeId: row.employeeId as string, leaveTypeId: row.leaveTypeId as string, year: row.year as number })) },
      select: { employeeId: true, leaveTypeId: true, year: true },
    });
    const existingKeys = new Set(existing.map((row) => `${row.employeeId}:${row.leaveTypeId}:${row.year}`));

    return draft.map((row): RowResult<BalanceRow> => {
      const key = `${row.employeeId}:${row.leaveTypeId}:${row.year}`;
      if (keys.get(key) === -1) row.errors.push('The same employee, leave type and year appear more than once');
      const ok = row.errors.length === 0 && row.employeeId && row.leaveTypeId && typeof row.year === 'number' && row.allocated !== undefined;
      const exists = existingKeys.has(key);
      return {
        row: row.input.row,
        values: row.values,
        errors: row.errors,
        warnings: row.warnings,
        action: ok ? (exists ? 'update' : 'create') : 'skip',
        ...(ok
          ? {
              data: {
                employeeId: row.employeeId as string,
                leaveTypeId: row.leaveTypeId as string,
                year: row.year as number,
                allocated: row.allocated as number,
                carriedForward: row.carriedForward,
                used: row.used,
                exists,
              },
            }
          : {}),
      };
    });
  },

  async commit(rows) {
    const outcomes: CommitOutcome[] = [];
    for (const row of rows) {
      if (!row.data) continue;
      const { employeeId, leaveTypeId, year, allocated, carriedForward, used, exists } = row.data;
      try {
        await prisma.leaveBalance.upsert({
          where: { employeeId_leaveTypeId_year: { employeeId, leaveTypeId, year } },
          create: { employeeId, leaveTypeId, year, allocated, carriedForward: carriedForward ?? 0, used: used ?? 0 },
          update: { allocated, ...(carriedForward !== undefined ? { carriedForward } : {}), ...(used !== undefined ? { used } : {}) },
        });
        outcomes.push({ row: row.row, status: exists ? 'updated' : 'created' });
      } catch (error) {
        outcomes.push({ row: row.row, status: 'failed', message: error instanceof Error ? error.message : 'Could not save the balance' });
      }
    }
    return outcomes;
  },
};
