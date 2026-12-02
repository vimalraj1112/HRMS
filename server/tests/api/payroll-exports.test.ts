import ExcelJS from 'exceljs';
import request from 'supertest';
import { beforeAll, describe, expect, it } from 'vitest';
import { env } from '../../src/config/env';
import { prisma } from '../../src/config/prisma';
import { ACCOUNTS, app, login, type LoginResult } from '../helpers/testApp';

const bearer = (session: LoginResult) => ({ Authorization: `Bearer ${session.accessToken}` });

/** Collects a binary response body. */
const binary = (response: request.Response, callback: (error: Error | null, body: Buffer) => void) => {
  const chunks: Buffer[] = [];
  const stream = response as unknown as NodeJS.ReadableStream;
  stream.on('data', (chunk: Buffer) => chunks.push(chunk));
  stream.on('end', () => callback(null, Buffer.concat(chunks)));
};

/** Two months back: clear of the months other payroll tests process. */
function period() {
  const now = new Date();
  const date = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 2, 1));
  return { year: date.getUTCFullYear(), month: date.getUTCMonth() + 1 };
}

const UAN = '100123456789';

/** An account no other test file touches, so giving it a worked month affects nothing else. */
const WORKER = { email: 'arjun@superlink.local', password: env.SEED_DEFAULT_PASSWORD };

describe('payroll exports', () => {
  let finance: LoginResult;
  let hrAdmin: LoginResult;
  let employee: LoginResult;
  let runId: string;
  const { year, month } = period();

  beforeAll(async () => {
    [finance, hrAdmin, employee] = await Promise.all([login(ACCOUNTS.finance), login(ACCOUNTS.hrAdmin), login(WORKER)]);

    // Complete bank and PF details for one person, ESI for another (with a broken bank record).
    await prisma.employee.update({
      where: { id: employee.employeeId as string },
      data: { bankAccountNumber: '5010 0012 3456 78', bankIfsc: 'hdfc0001234', bankName: 'HDFC Bank', payMode: 'Bank Transfer', uan: UAN },
    });
    await prisma.employee.update({ where: { id: finance.employeeId as string }, data: { esiNumber: '3112345678', bankAccountNumber: '1234', bankIfsc: 'BAD' } });

    // Seeded attendance only covers the last month, so give these two a fully worked month.
    const days: Date[] = [];
    for (let day = 1; day <= new Date(Date.UTC(year, month, 0)).getUTCDate(); day += 1) {
      const date = new Date(Date.UTC(year, month - 1, day));
      if (date.getUTCDay() !== 0 && date.getUTCDay() !== 6) days.push(date);
    }
    for (const employeeId of [employee.employeeId as string, finance.employeeId as string]) {
      await prisma.attendance.deleteMany({ where: { employeeId, date: { gte: days[0], lte: days[days.length - 1] } } });
      await prisma.attendance.createMany({ data: days.map((date) => ({ employeeId, date, status: 'PRESENT' as const, source: 'MANUAL' as const })) });
    }

    const processed = await request(app).post('/api/v1/payroll/runs/process').set(bearer(finance)).send({ year, month }).expect(201);
    runId = processed.body.data.id as string;
  });

  it('is limited to payroll staff', async () => {
    await request(app).get(`/api/v1/payroll/runs/${runId}/exports`).set(bearer(hrAdmin)).expect(403);
    await request(app).get(`/api/v1/payroll/runs/${runId}/exports/bank`).set(bearer(employee)).expect(403);
    await request(app).get(`/api/v1/payroll/runs/${runId}/exports/payslips`).set(bearer(finance)).expect(400);
  });

  it('summarises who each file will include and what needs fixing', async () => {
    const res = await request(app).get(`/api/v1/payroll/runs/${runId}/exports`).set(bearer(finance)).expect(200);
    const data = res.body.data as {
      payslips: number;
      files: Record<'bank' | 'ecr' | 'esi', { rows: number; issues: string[] }>;
    };
    expect(data.payslips).toBeGreaterThan(5);
    expect(data.files.bank.issues.some((issue) => /IFSC "BAD"/.test(issue))).toBe(true);

    const slips = await prisma.payslip.findMany({
      where: { payrollRunId: runId },
      select: { pf: true, esi: true, employee: { select: { uan: true, esiNumber: true } } },
    });
    const withPf = slips.filter((slip) => Number(slip.pf) > 0);
    expect(data.files.ecr.rows).toBe(withPf.filter((slip) => slip.employee.uan).length);
    expect(data.files.ecr.rows + data.files.ecr.issues.length).toBe(withPf.length);
    const withEsi = slips.filter((slip) => Number(slip.esi) > 0);
    expect(data.files.esi.rows).toBe(withEsi.filter((slip) => slip.employee.esiNumber).length);
    expect(data.files.esi.rows).toBeGreaterThan(0);
  });

  it('builds the bank transfer file from net pay', async () => {
    const res = await request(app).get(`/api/v1/payroll/runs/${runId}/exports/bank`).set(bearer(finance)).buffer(true).parse(binary).expect(200);
    expect(res.headers['content-disposition']).toContain(`bank-transfer-${year}-${String(month).padStart(2, '0')}.csv`);
    const lines = (res.body as Buffer).toString('utf8').trim().split('\r\n');
    expect(lines[0]).toBe('Beneficiary Name,Account Number,IFSC,Bank Name,Amount,Payment Mode,Narration,Employee Code,Email');

    const slip = await prisma.payslip.findFirstOrThrow({ where: { payrollRunId: runId, employeeId: employee.employeeId as string } });
    const row = lines.find((line) => line.includes(',50100012345678,'))?.split(',') ?? [];
    expect(row[2]).toBe('HDFC0001234');
    expect(row[4]).toBe(Number(slip.netSalary).toFixed(2));
    expect(row[5]).toBe('NEFT');
    // The broken IFSC is left out.
    expect(lines.some((line) => line.includes(',BAD,'))).toBe(false);
  });

  it('builds the PF ECR in the #~# format', async () => {
    const res = await request(app).get(`/api/v1/payroll/runs/${runId}/exports/ecr`).set(bearer(finance)).buffer(true).parse(binary).expect(200);
    const lines = (res.body as Buffer).toString('utf8').trim().split(/\r?\n/);
    const fields = lines.find((line) => line.startsWith(`${UAN}#~#`))?.split('#~#') ?? [];
    expect(fields).toHaveLength(11);

    const slip = await prisma.payslip.findFirstOrThrow({ where: { payrollRunId: runId, employeeId: employee.employeeId as string } });
    expect(Number(fields[3])).toBeLessThanOrEqual(15000); // EPF wages capped at the ceiling
    expect(Number(fields[4])).toBeLessThanOrEqual(15000); // EPS wages
    expect(Number(fields[6])).toBe(Math.round(Number(slip.pf)));
    expect(Number(fields[7]) + Number(fields[8])).toBe(Math.round(Number(slip.employerPf)));
    expect(Number(fields[9])).toBe(slip.lopDays);
  });

  it('builds the ESI contribution file for covered employees', async () => {
    const res = await request(app).get(`/api/v1/payroll/runs/${runId}/exports/esi`).set(bearer(finance)).buffer(true).parse(binary).expect(200);
    const lines = (res.body as Buffer).toString('utf8').trim().split('\r\n');
    expect(lines[0]).toContain('IP Number');
    expect(lines.some((line) => line.startsWith('3112345678,'))).toBe(true);
  });

  it('builds a payroll register with a totals row', async () => {
    const res = await request(app).get(`/api/v1/payroll/runs/${runId}/exports/register`).set(bearer(finance)).buffer(true).parse(binary).expect(200);
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(res.body);
    const sheet = workbook.worksheets[0];
    const slips = await prisma.payslip.count({ where: { payrollRunId: runId } });
    expect(sheet?.rowCount).toBe(slips + 2);
    expect(sheet?.getRow(1).getCell(1).value).toBe('Employee code');
    const total = sheet?.getRow(slips + 2);
    expect(total?.getCell(1).value).toBe('Total');
    expect(JSON.stringify(total?.getCell(16).value)).toContain('SUM(');

    const audit = await prisma.auditLog.findFirst({ where: { action: 'REPORT_EXPORT', entityId: runId }, orderBy: { createdAt: 'desc' } });
    expect(audit?.newValue).toMatchObject({ export: 'register' });
  });

  it('builds an annual TDS statement for the financial year', async () => {
    const financialYear = month >= 4 ? year : year - 1;
    const res = await request(app).get(`/api/v1/payroll/tds-statement?financialYear=${financialYear}`).set(bearer(finance)).buffer(true).parse(binary).expect(200);
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(res.body);
    const sheet = workbook.worksheets[0];
    expect(sheet?.getRow(1).getCell(1).value).toBe('Employee code');
    expect(sheet?.rowCount).toBeGreaterThan(5);

    await request(app).get('/api/v1/payroll/tds-statement?financialYear=2001').set(bearer(finance)).expect(422);
    await request(app).get(`/api/v1/payroll/tds-statement?financialYear=${financialYear}`).set(bearer(hrAdmin)).expect(403);
  });
});
