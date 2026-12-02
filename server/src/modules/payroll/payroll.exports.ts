import ExcelJS from 'exceljs';
import { AuditAction, PayrollStatus, type Prisma } from '@prisma/client';
import { prisma } from '../../config/prisma';
import { recordAudit, type RequestMeta } from '../../services/audit.service';
import { ApiError } from '../../utils/ApiError';
import { STATUTORY_RULES, calculateAnnualTax } from './statutory';

/**
 * Files Finance needs after a payroll run: the bank transfer file, the payroll
 * register, the EPFO ECR and the ESIC monthly contribution file, plus an
 * annual TDS statement per financial year. Each is built from stored payslips,
 * so a locked run always exports the same figures.
 */

export type ExportKind = 'bank' | 'register' | 'ecr' | 'esi';

interface Actor {
  id: string;
  email: string;
}

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

const num = (value: Prisma.Decimal | number | null | undefined): number => (value === null || value === undefined ? 0 : Number(value));
const round = (value: number): number => Math.round(value);
const money = (value: number): string => value.toFixed(2);

const SLIP_SELECT = {
  id: true,
  month: true,
  year: true,
  basicSalary: true,
  hra: true,
  transportAllowance: true,
  medicalAllowance: true,
  otherAllowance: true,
  leaveEncashment: true,
  grossSalary: true,
  pf: true,
  esi: true,
  professionalTax: true,
  tds: true,
  otherDeduction: true,
  totalDeductions: true,
  netSalary: true,
  employerPf: true,
  employerEsi: true,
  statutory: true,
  workingDays: true,
  daysPresent: true,
  daysPaidLeave: true,
  lopDays: true,
  employee: {
    select: {
      id: true,
      employeeCode: true,
      firstName: true,
      middleName: true,
      lastName: true,
      email: true,
      panNumber: true,
      uan: true,
      pfNumber: true,
      esiNumber: true,
      bankName: true,
      bankAccountNumber: true,
      bankIfsc: true,
      payMode: true,
      pfEnabled: true,
      exitDate: true,
      department: { select: { name: true } },
      designation: { select: { name: true } },
    },
  },
} as const;

type Slip = Prisma.PayslipGetPayload<{ select: typeof SLIP_SELECT }>;

const fullName = (employee: Slip['employee']): string =>
  [employee.firstName, employee.middleName, employee.lastName].filter(Boolean).join(' ');

/** Stored PF breakdown on the payslip, if the statutory engine produced it. */
function pfBreakdown(slip: Slip): { wage: number; employerEps: number; employerEpf: number } | null {
  const statutory = slip.statutory as { pf?: { wage?: number; employerEps?: number; employerEpf?: number } } | null;
  if (!statutory?.pf || typeof statutory.pf.wage !== 'number') return null;
  return { wage: statutory.pf.wage, employerEps: statutory.pf.employerEps ?? 0, employerEpf: statutory.pf.employerEpf ?? 0 };
}

const isBankTransfer = (payMode: string | null): boolean => !payMode || /bank|neft|transfer|imps|rtgs/i.test(payMode);
const IFSC = /^[A-Z]{4}0[A-Z0-9]{6}$/;

async function loadRun(runId: string) {
  const run = await prisma.payrollRun.findUnique({ where: { id: runId }, select: { id: true, month: true, year: true, status: true } });
  if (!run) throw ApiError.notFound('Payroll run not found');
  if (run.status === PayrollStatus.DRAFT) throw ApiError.unprocessable('Process the payroll run before exporting it');
  const slips = await prisma.payslip.findMany({
    where: { payrollRunId: run.id },
    select: SLIP_SELECT,
    orderBy: { employee: { employeeCode: 'asc' } },
  });
  return { run, slips };
}

/* ───────────────────────────── Readiness ───────────────────────────── */

/**
 * Who would be left out of each file and why, so Finance can fix employee
 * records (bank details, UAN, ESI number) before downloading.
 */
export async function exportSummary(runId: string) {
  const { run, slips } = await loadRun(runId);

  const bankIssues: string[] = [];
  let bankCount = 0;
  let bankTotal = 0;
  let otherPayModes = 0;
  const ecrIssues: string[] = [];
  let ecrCount = 0;
  const esiIssues: string[] = [];
  let esiCount = 0;

  for (const slip of slips) {
    const employee = slip.employee;
    const label = `${employee.employeeCode} ${fullName(employee)}`;
    if (!isBankTransfer(employee.payMode)) otherPayModes += 1;
    else if (!employee.bankAccountNumber || !employee.bankIfsc) bankIssues.push(`${label}: no bank account or IFSC`);
    else if (!IFSC.test(employee.bankIfsc.toUpperCase())) bankIssues.push(`${label}: IFSC "${employee.bankIfsc}" looks wrong`);
    else {
      bankCount += 1;
      bankTotal += num(slip.netSalary);
    }

    if (num(slip.pf) > 0) {
      if (!employee.uan) ecrIssues.push(`${label}: PF deducted but no UAN`);
      else ecrCount += 1;
    }
    if (num(slip.esi) > 0) {
      if (!employee.esiNumber) esiIssues.push(`${label}: ESI deducted but no ESI (IP) number`);
      else esiCount += 1;
    }
  }

  const sum = (key: 'grossSalary' | 'netSalary' | 'pf' | 'employerPf' | 'esi' | 'employerEsi' | 'professionalTax' | 'tds') =>
    Math.round(slips.reduce((total, slip) => total + num(slip[key]), 0) * 100) / 100;

  return {
    run: { ...run, label: `${MONTHS[run.month - 1]} ${run.year}` },
    payslips: slips.length,
    totals: {
      gross: sum('grossSalary'),
      net: sum('netSalary'),
      pfEmployee: sum('pf'),
      pfEmployer: sum('employerPf'),
      esiEmployee: sum('esi'),
      esiEmployer: sum('employerEsi'),
      professionalTax: sum('professionalTax'),
      tds: sum('tds'),
    },
    files: {
      bank: { rows: bankCount, amount: Math.round(bankTotal * 100) / 100, otherPayModes, issues: bankIssues },
      register: { rows: slips.length, issues: [] as string[] },
      ecr: { rows: ecrCount, issues: ecrIssues },
      esi: { rows: esiCount, issues: esiIssues },
    },
  };
}

/* ───────────────────────────── Files ───────────────────────────── */

const csvCell = (value: string | number): string => {
  const text = String(value);
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
};
const csv = (rows: Array<Array<string | number>>): string => `${rows.map((row) => row.map(csvCell).join(',')).join('\r\n')}\r\n`;

/** NEFT bulk upload: one row per employee paid by bank transfer, with valid details. */
function bankFile(run: { month: number; year: number }, slips: Slip[]): string {
  const narration = `Salary ${MONTHS[run.month - 1]?.slice(0, 3)} ${run.year}`;
  const rows: Array<Array<string | number>> = [
    ['Beneficiary Name', 'Account Number', 'IFSC', 'Bank Name', 'Amount', 'Payment Mode', 'Narration', 'Employee Code', 'Email'],
  ];
  for (const slip of slips) {
    const employee = slip.employee;
    if (!isBankTransfer(employee.payMode) || !employee.bankAccountNumber || !employee.bankIfsc) continue;
    if (!IFSC.test(employee.bankIfsc.toUpperCase()) || num(slip.netSalary) <= 0) continue;
    rows.push([
      fullName(employee),
      employee.bankAccountNumber.replace(/\s+/g, ''),
      employee.bankIfsc.toUpperCase(),
      employee.bankName ?? '',
      money(num(slip.netSalary)),
      'NEFT',
      narration,
      employee.employeeCode,
      employee.email,
    ]);
  }
  return csv(rows);
}

/**
 * EPFO ECR 2.0 text file: one member per line, fields separated by #~#.
 * Wages and contributions are whole rupees, as the portal requires.
 */
function ecrFile(slips: Slip[]): string {
  const ceiling = STATUTORY_RULES.pf.wageCeiling;
  const lines: string[] = [];
  for (const slip of slips) {
    const employee = slip.employee;
    if (num(slip.pf) <= 0 || !employee.uan) continue;
    const pf = pfBreakdown(slip);
    const epfWages = round(pf?.wage ?? num(slip.basicSalary));
    const epsWages = Math.min(epfWages, ceiling);
    const epfContribution = round(num(slip.pf));
    const epsContribution = round(pf?.employerEps ?? Math.round(epsWages * STATUTORY_RULES.pf.epsRate));
    const epfEpsDiff = round(pf?.employerEpf ?? Math.max(0, num(slip.employerPf) - epsContribution));
    lines.push(
      [
        employee.uan.replace(/\s+/g, ''),
        fullName(employee).toUpperCase(),
        round(num(slip.grossSalary)),
        epfWages,
        epsWages,
        epsWages, // EDLI wages follow the same ceiling as EPS
        epfContribution,
        epsContribution,
        epfEpsDiff,
        slip.lopDays, // NCP (non-contributing) days
        0, // refund of advances
      ].join('#~#'),
    );
  }
  return lines.length > 0 ? `${lines.join('\n')}\n` : '';
}

/** ESIC monthly contribution upload: IP number, name, days paid and wages. */
function esiFile(slips: Slip[], run: { month: number; year: number }): string {
  const rows: Array<Array<string | number>> = [
    ['IP Number', 'IP Name', 'No of Days for which wages paid/payable during the month', 'Total Monthly Wages', 'Reason Code for Zero workings days', 'Last Working Day'],
  ];
  const monthEnd = new Date(Date.UTC(run.year, run.month, 0));
  for (const slip of slips) {
    const employee = slip.employee;
    if (num(slip.esi) <= 0 || !employee.esiNumber) continue;
    const paidDays = Math.max(0, slip.workingDays - slip.lopDays);
    const leftThisMonth = employee.exitDate && employee.exitDate <= monthEnd && employee.exitDate.getUTCMonth() + 1 === run.month;
    rows.push([
      employee.esiNumber.replace(/\s+/g, ''),
      fullName(employee),
      paidDays,
      round(num(slip.grossSalary) - num(slip.leaveEncashment)),
      paidDays === 0 ? 1 : '',
      leftThisMonth && employee.exitDate
        ? `${String(employee.exitDate.getUTCDate()).padStart(2, '0')}/${String(run.month).padStart(2, '0')}/${run.year}`
        : '',
    ]);
  }
  return csv(rows);
}

/** Every payslip with each earning, deduction and employer contribution. */
async function registerFile(run: { month: number; year: number }, slips: Slip[]): Promise<Buffer> {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'HRMS';
  const sheet = workbook.addWorksheet(`${MONTHS[run.month - 1]?.slice(0, 3)} ${run.year}`, { views: [{ state: 'frozen', ySplit: 1, xSplit: 2 }] });

  const columns: Array<{ header: string; key: string; width: number; money?: boolean }> = [
    { header: 'Employee code', key: 'code', width: 14 },
    { header: 'Name', key: 'name', width: 24 },
    { header: 'Department', key: 'department', width: 18 },
    { header: 'Designation', key: 'designation', width: 20 },
    { header: 'PAN', key: 'pan', width: 12 },
    { header: 'UAN', key: 'uan', width: 14 },
    { header: 'Working days', key: 'workingDays', width: 10 },
    { header: 'Paid days', key: 'paidDays', width: 10 },
    { header: 'LOP days', key: 'lop', width: 9 },
    { header: 'Basic', key: 'basic', width: 12, money: true },
    { header: 'HRA', key: 'hra', width: 12, money: true },
    { header: 'Transport', key: 'transport', width: 12, money: true },
    { header: 'Medical', key: 'medical', width: 12, money: true },
    { header: 'Other allowance', key: 'other', width: 14, money: true },
    { header: 'Leave encashment', key: 'encash', width: 14, money: true },
    { header: 'Gross', key: 'gross', width: 13, money: true },
    { header: 'PF', key: 'pf', width: 11, money: true },
    { header: 'ESI', key: 'esi', width: 10, money: true },
    { header: 'Professional tax', key: 'pt', width: 12, money: true },
    { header: 'TDS', key: 'tds', width: 11, money: true },
    { header: 'Other deduction', key: 'otherDeduction', width: 13, money: true },
    { header: 'Total deductions', key: 'deductions', width: 14, money: true },
    { header: 'Net pay', key: 'net', width: 13, money: true },
    { header: 'Employer PF', key: 'employerPf', width: 12, money: true },
    { header: 'Employer ESI', key: 'employerEsi', width: 12, money: true },
    { header: 'Cost to company', key: 'ctc', width: 14, money: true },
    { header: 'Bank account', key: 'account', width: 18 },
    { header: 'IFSC', key: 'ifsc', width: 13 },
  ];
  sheet.columns = columns.map(({ header, key, width }) => ({ header, key, width }));
  const header = sheet.getRow(1);
  header.font = { bold: true, color: { argb: 'FFFFFFFF' } };
  header.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0E7D57' } };
  header.alignment = { wrapText: true, vertical: 'middle' };
  header.height = 30;

  for (const slip of slips) {
    const employee = slip.employee;
    sheet.addRow({
      code: employee.employeeCode,
      name: fullName(employee),
      department: employee.department?.name ?? '',
      designation: employee.designation?.name ?? '',
      pan: employee.panNumber ?? '',
      uan: employee.uan ?? '',
      workingDays: slip.workingDays,
      paidDays: Math.max(0, slip.workingDays - slip.lopDays),
      lop: slip.lopDays,
      basic: num(slip.basicSalary),
      hra: num(slip.hra),
      transport: num(slip.transportAllowance),
      medical: num(slip.medicalAllowance),
      other: num(slip.otherAllowance),
      encash: num(slip.leaveEncashment),
      gross: num(slip.grossSalary),
      pf: num(slip.pf),
      esi: num(slip.esi),
      pt: num(slip.professionalTax),
      tds: num(slip.tds),
      otherDeduction: num(slip.otherDeduction),
      deductions: num(slip.totalDeductions),
      net: num(slip.netSalary),
      employerPf: num(slip.employerPf),
      employerEsi: num(slip.employerEsi),
      ctc: num(slip.grossSalary) + num(slip.employerPf) + num(slip.employerEsi),
      account: employee.bankAccountNumber ?? '',
      ifsc: employee.bankIfsc ?? '',
    });
  }

  // Totals row with live formulas, so edits in Excel still add up.
  const last = slips.length + 1;
  const totals = sheet.addRow({ code: 'Total', name: `${slips.length} employees` });
  totals.font = { bold: true };
  columns.forEach((column, index) => {
    const letter = sheet.getColumn(index + 1).letter;
    if (column.money) {
      sheet.getColumn(index + 1).numFmt = '#,##0.00';
      totals.getCell(index + 1).value = slips.length > 0 ? { formula: `SUM(${letter}2:${letter}${last})` } : 0;
    }
  });
  totals.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFECF8F2' } };

  return Buffer.from(await workbook.xlsx.writeBuffer());
}

export async function buildExport(runId: string, kind: ExportKind, actor: Actor, meta: RequestMeta) {
  const { run, slips } = await loadRun(runId);
  const stamp = `${run.year}-${String(run.month).padStart(2, '0')}`;

  let file: { body: Buffer; filename: string; contentType: string };
  if (kind === 'bank') {
    file = { body: Buffer.from(bankFile(run, slips), 'utf8'), filename: `bank-transfer-${stamp}.csv`, contentType: 'text/csv; charset=utf-8' };
  } else if (kind === 'ecr') {
    const text = ecrFile(slips);
    if (!text) throw ApiError.unprocessable('No one in this run has PF deducted with a UAN on file');
    file = { body: Buffer.from(text, 'utf8'), filename: `pf-ecr-${stamp}.txt`, contentType: 'text/plain; charset=utf-8' };
  } else if (kind === 'esi') {
    file = { body: Buffer.from(esiFile(slips, run), 'utf8'), filename: `esi-contribution-${stamp}.csv`, contentType: 'text/csv; charset=utf-8' };
  } else {
    file = { body: await registerFile(run, slips), filename: `payroll-register-${stamp}.xlsx`, contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' };
  }

  await recordAudit({
    userId: actor.id,
    userEmail: actor.email,
    action: AuditAction.REPORT_EXPORT,
    entity: 'PayrollRun',
    entityId: run.id,
    meta,
    newValue: { export: kind, period: stamp, file: file.filename },
  });

  return file;
}

/* ───────────────────────────── Annual TDS statement ───────────────────────────── */

/**
 * One row per employee for a financial year (April–March): salary paid, the
 * tax worked out under the new regime, TDS deducted month by month, and what
 * is still due. The working for Form 16 Part B and the quarterly 24Q return.
 */
export async function tdsStatement(financialYear: number, actor: Actor, meta: RequestMeta): Promise<{ body: Buffer; filename: string }> {
  const slips = await prisma.payslip.findMany({
    where: { OR: [{ year: financialYear, month: { gte: 4 } }, { year: financialYear + 1, month: { lte: 3 } }] },
    select: SLIP_SELECT,
    orderBy: [{ employee: { employeeCode: 'asc' } }, { year: 'asc' }, { month: 'asc' }],
  });
  if (slips.length === 0) throw ApiError.unprocessable(`There are no payslips for FY ${financialYear}-${String((financialYear + 1) % 100).padStart(2, '0')}`);

  const fyMonths = [4, 5, 6, 7, 8, 9, 10, 11, 12, 1, 2, 3];
  const byEmployee = new Map<string, Slip[]>();
  for (const slip of slips) {
    const list = byEmployee.get(slip.employee.id) ?? [];
    list.push(slip);
    byEmployee.set(slip.employee.id, list);
  }

  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'HRMS';
  const label = `FY ${financialYear}-${String((financialYear + 1) % 100).padStart(2, '0')}`;
  const sheet = workbook.addWorksheet(label, { views: [{ state: 'frozen', ySplit: 1, xSplit: 2 }] });
  sheet.columns = [
    { header: 'Employee code', key: 'code', width: 14 },
    { header: 'Name', key: 'name', width: 24 },
    { header: 'PAN', key: 'pan', width: 12 },
    ...fyMonths.map((month) => ({ header: `TDS ${MONTHS[month - 1]?.slice(0, 3)}`, key: `m${month}`, width: 10 })),
    { header: 'Gross salary paid', key: 'gross', width: 15 },
    { header: 'Professional tax', key: 'pt', width: 12 },
    { header: 'Standard deduction', key: 'sd', width: 13 },
    { header: 'Taxable income', key: 'taxable', width: 14 },
    { header: 'Tax on income (new regime)', key: 'tax', width: 15 },
    { header: 'TDS deducted', key: 'tds', width: 13 },
    { header: 'Balance due', key: 'balance', width: 12 },
  ];
  const header = sheet.getRow(1);
  header.font = { bold: true, color: { argb: 'FFFFFFFF' } };
  header.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0E7D57' } };
  header.alignment = { wrapText: true, vertical: 'middle' };
  header.height = 30;

  for (const list of byEmployee.values()) {
    const employee = list[0]?.employee;
    if (!employee) continue;
    const gross = list.reduce((total, slip) => total + num(slip.grossSalary), 0);
    const tdsTotal = list.reduce((total, slip) => total + num(slip.tds), 0);
    const tax = calculateAnnualTax(gross);
    const row: Record<string, string | number> = {
      code: employee.employeeCode,
      name: fullName(employee),
      pan: employee.panNumber ?? 'PAN missing',
      gross,
      pt: list.reduce((total, slip) => total + num(slip.professionalTax), 0),
      sd: tax.standardDeduction,
      taxable: tax.taxableIncome,
      tax: tax.totalTax,
      tds: tdsTotal,
      balance: Math.round((tax.totalTax - tdsTotal) * 100) / 100,
    };
    for (const slip of list) row[`m${slip.month}`] = num(slip.tds);
    sheet.addRow(row);
  }
  sheet.columns.forEach((column, index) => {
    if (index >= 3) column.numFmt = '#,##0.00';
  });
  sheet.addRow({});
  sheet.addRow({ code: 'Tax is projected on salary paid this financial year under the new regime, with the standard deduction, 87A rebate and 4% cess. Income from previous employers and other sources is not included.' });

  await recordAudit({
    userId: actor.id,
    userEmail: actor.email,
    action: AuditAction.REPORT_EXPORT,
    entity: 'Payslip',
    entityId: null,
    meta,
    newValue: { export: 'tds-statement', financialYear, employees: byEmployee.size },
  });

  return { body: Buffer.from(await workbook.xlsx.writeBuffer()), filename: `tds-statement-fy${financialYear}-${String((financialYear + 1) % 100).padStart(2, '0')}.xlsx` };
}

