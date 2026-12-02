import request from 'supertest';
import { beforeAll, describe, expect, it } from 'vitest';
import { env } from '../../src/config/env';
import { prisma } from '../../src/config/prisma';
import { addUtcDays, startOfUtcDay, toDateInputValue } from '../../src/utils/workdays';
import { ACCOUNTS, app, login, type LoginResult } from '../helpers/testApp';

const bearer = (session: LoginResult) => ({ Authorization: `Bearer ${session.accessToken}` });
const csv = (lines: string[]) => Buffer.from(lines.join('\r\n'), 'utf8');

/** dd-mm-yyyy, the format most people type. */
const dayFirst = (date: Date) => toDateInputValue(date).split('-').reverse().join('-');

interface PreviewRow {
  row: number;
  action: string;
  errors: string[];
  warnings: string[];
}

interface Preview {
  summary: { total: number; create: number; update: number; skip: number; invalid: number };
  rows: PreviewRow[];
  ignoredColumns: string[];
}

describe('/api/v1/imports', () => {
  let hrAdmin: LoginResult;
  let finance: LoginResult;
  let employee: LoginResult;
  let department: { name: string };
  let designation: { code: string };

  beforeAll(async () => {
    [hrAdmin, finance, employee] = await Promise.all([login(ACCOUNTS.hrAdmin), login(ACCOUNTS.finance), login(ACCOUNTS.employee)]);
    department = await prisma.department.findFirstOrThrow({ select: { name: true } });
    designation = await prisma.designation.findFirstOrThrow({ select: { code: true } });
  });

  it('offers each role only the imports it may run', async () => {
    const forHr = await request(app).get('/api/v1/imports').set(bearer(hrAdmin)).expect(200);
    expect((forHr.body.data as Array<{ type: string }>).map((entry) => entry.type)).toEqual(['employees', 'leave-balances', 'attendance']);

    const forFinance = await request(app).get('/api/v1/imports').set(bearer(finance)).expect(200);
    expect((forFinance.body.data as Array<{ type: string }>).map((entry) => entry.type)).toEqual(['salary-structures']);

    const forEmployee = await request(app).get('/api/v1/imports').set(bearer(employee)).expect(200);
    expect(forEmployee.body.data).toEqual([]);

    await request(app)
      .post('/api/v1/imports/employees/preview')
      .set(bearer(employee))
      .attach('file', csv(['First name,Last name,Email,Joining date']), 'people.csv')
      .expect(403);
    await request(app).post('/api/v1/imports/salary-structures/preview').set(bearer(hrAdmin)).attach('file', csv(['x']), 'x.csv').expect(403);
  });

  it('serves an Excel template', async () => {
    const res = await request(app)
      .get('/api/v1/imports/employees/template')
      .set(bearer(hrAdmin))
      .buffer(true)
      .parse((response, callback) => {
        const chunks: Buffer[] = [];
        response.on('data', (chunk: Buffer) => chunks.push(chunk));
        response.on('end', () => callback(null, Buffer.concat(chunks)));
      })
      .expect(200);
    expect(res.headers['content-type']).toContain('spreadsheetml');
    expect((res.body as Buffer).subarray(0, 2).toString()).toBe('PK');
  });

  it('rejects files without the required columns or of the wrong type', async () => {
    const missing = await request(app)
      .post('/api/v1/imports/employees/preview')
      .set(bearer(hrAdmin))
      .attach('file', csv(['First name,Email', 'Ravi,ravi@x.test']), 'people.csv')
      .expect(422);
    expect(missing.body.message).toMatch(/Last name.*Joining date/);

    await request(app).post('/api/v1/imports/employees/preview').set(bearer(hrAdmin)).attach('file', Buffer.from('x'), 'people.pdf').expect(400);
  });

  it('previews employees row by row, then imports the valid ones with accounts', async () => {
    const file = csv([
      'Emp ID,First name,Last name,Work email,Joining date,Department,Designation,Reporting manager,Gender,Type,PF,Favourite colour',
      `IMP001,Asha,Menon,asha.menon@import.test,01-11-2026,${department.name},${designation.code},IMP002,F,Full time,Yes,Blue`,
      `IMP002,Kiran,Rao,kiran.rao@import.test,2026-10-15,${department.name},,,Male,Contract,No,`,
      `,Dup,Person,${ACCOUNTS.employee.email},01-11-2026,,,,,,,`,
      'IMP004,Bad,Date,bad.date@import.test,31-02-2026,Nowhere,,,,,,',
    ]);

    const preview = await request(app).post('/api/v1/imports/employees/preview').set(bearer(hrAdmin)).attach('file', file, 'people.csv').expect(200);
    const data = preview.body.data as Preview;
    expect(data.summary).toMatchObject({ total: 4, create: 2, invalid: 2 });
    expect(data.ignoredColumns).toEqual(['Favourite colour']);
    expect(data.rows[2]?.errors.join(' ')).toMatch(/already has an employee record/);
    expect(data.rows[3]?.errors.join(' ')).toMatch(/not a date/);
    expect(data.rows[3]?.errors.join(' ')).toMatch(/Department "Nowhere" does not exist/);

    // Nothing is written by a preview.
    expect(await prisma.employee.count({ where: { email: { endsWith: '@import.test' } } })).toBe(0);

    const committed = await request(app)
      .post('/api/v1/imports/employees/commit')
      .set(bearer(hrAdmin))
      .field('createAccounts', 'true')
      .attach('file', file, 'people.csv')
      .expect(200);
    expect(committed.body.data).toMatchObject({ created: 2, failed: 0, skipped: 2 });

    const asha = await prisma.employee.findUniqueOrThrow({
      where: { email: 'asha.menon@import.test' },
      select: { gender: true, managerId: true, user: { select: { role: true, mustChangePassword: true } } },
    });
    const kiran = await prisma.employee.findUniqueOrThrow({ where: { email: 'kiran.rao@import.test' }, select: { id: true, pfEnabled: true, employmentType: true } });
    expect(asha.gender).toBe('FEMALE');
    expect(asha.managerId).toBe(kiran.id); // manager listed later in the same file
    expect(asha.user).toEqual({ role: 'EMPLOYEE', mustChangePassword: true });
    expect(kiran).toMatchObject({ pfEnabled: false, employmentType: 'CONTRACT' });

    const audit = await prisma.auditLog.findFirst({ where: { action: 'DATA_IMPORT' }, orderBy: { createdAt: 'desc' } });
    expect(audit?.newValue).toMatchObject({ type: 'employees', created: 2 });

    // Importing the same file again creates nothing.
    await request(app).post('/api/v1/imports/employees/commit').set(bearer(hrAdmin)).attach('file', file, 'people.csv').expect(422);
  });

  it('creates and updates leave balances', async () => {
    const code = (await prisma.employee.findUniqueOrThrow({ where: { email: 'asha.menon@import.test' }, select: { employeeCode: true } })).employeeCode;
    const year = new Date().getUTCFullYear() + 3;
    const file = (allocated: number) => csv(['Employee code,Leave type,Year,Allocated,Carried forward,Used', `${code},CL,${year},${allocated},2,1`, 'NOPE,CL,,5,,']);

    const first = await request(app).post('/api/v1/imports/leave-balances/commit').set(bearer(hrAdmin)).attach('file', file(10), 'b.csv').expect(200);
    expect(first.body.data).toMatchObject({ created: 1, skipped: 1 });

    const preview = await request(app).post('/api/v1/imports/leave-balances/preview').set(bearer(hrAdmin)).attach('file', file(12), 'b.csv').expect(200);
    expect((preview.body.data as Preview).rows[0]?.action).toBe('update');

    await request(app).post('/api/v1/imports/leave-balances/commit').set(bearer(hrAdmin)).attach('file', file(12), 'b.csv').expect(200);
    const balance = await prisma.leaveBalance.findFirstOrThrow({ where: { employee: { employeeCode: code }, leaveType: { code: 'CL' }, year } });
    expect(Number(balance.allocated)).toBe(12);
    expect(Number(balance.carriedForward)).toBe(2);
    expect(Number(balance.used)).toBe(1);
  });

  it('imports attendance, working out status from the shift', async () => {
    const code = (await prisma.employee.findUniqueOrThrow({ where: { email: 'kiran.rao@import.test' }, select: { employeeCode: true } })).employeeCode;
    // A Wednesday about three months back, clear of the seeded month and the test payroll period.
    let day = addUtcDays(startOfUtcDay(new Date()), -95);
    while (day.getUTCDay() !== 3) day = addUtcDays(day, -1);
    const days = [0, 1, 2, 3, 4].map((offset) => dayFirst(addUtcDays(day, offset)));
    const future = dayFirst(addUtcDays(startOfUtcDay(new Date()), 5));

    const file = csv([
      'Emp code,Date,In time,Out time,Status',
      `${code},${days[0]},09:28,18:40,`,
      `${code},${days[1]},10:15 AM,6:30 PM,`,
      `${code},${days[2]},09:30,12:00,`,
      `${code},${days[3]},,,`,
      `${code},${days[4]},,,WO`,
      `${code},${future},09:30,18:30,`,
    ]);

    const preview = await request(app).post('/api/v1/imports/attendance/preview').set(bearer(hrAdmin)).attach('file', file, 'punches.csv').expect(200);
    expect((preview.body.data as Preview).summary).toMatchObject({ create: 5, invalid: 1 });

    const committed = await request(app).post('/api/v1/imports/attendance/commit').set(bearer(hrAdmin)).attach('file', file, 'punches.csv').expect(200);
    expect(committed.body.data.created).toBe(5);

    const rows = await prisma.attendance.findMany({
      where: { employee: { employeeCode: code } },
      orderBy: { date: 'asc' },
      select: { status: true, source: true, lateMinutes: true, overtimeMinutes: true, totalMinutes: true },
    });
    expect(rows.map((row) => row.status)).toEqual(['PRESENT', 'LATE', 'HALF_DAY', 'ABSENT', 'WEEK_OFF']);
    expect(rows.every((row) => row.source === 'IMPORT')).toBe(true);
    expect(rows[1]?.lateMinutes).toBe(45);
    expect(rows[0]?.overtimeMinutes).toBe(72);

    // Re-importing skips existing days unless overwriting is switched on.
    const again = await request(app).post('/api/v1/imports/attendance/preview').set(bearer(hrAdmin)).attach('file', file, 'punches.csv').expect(200);
    expect((again.body.data as Preview).summary).toMatchObject({ create: 0, update: 0, skip: 5 });
    const overwrite = await request(app)
      .post('/api/v1/imports/attendance/preview')
      .set(bearer(hrAdmin))
      .field('overwrite', 'true')
      .attach('file', file, 'punches.csv')
      .expect(200);
    expect((overwrite.body.data as Preview).summary.update).toBe(5);
  });

  it('imports salary structures with statutory deductions for finance', async () => {
    const code = (await prisma.employee.findUniqueOrThrow({ where: { email: 'kiran.rao@import.test' }, select: { employeeCode: true } })).employeeCode;
    const start = `01-01-${new Date().getUTCFullYear() + 5}`;
    const file = csv(['Employee code,Effective from,Basic,HRA,Special allowance', `${code},${start},"30,000",12000,8000`, `${code},${start},1000,,`]);

    const preview = await request(app).post('/api/v1/imports/salary-structures/preview').set(bearer(finance)).attach('file', file, 's.csv').expect(200);
    expect((preview.body.data as Preview).rows[1]?.errors.join(' ')).toMatch(/more than once/);

    const committed = await request(app).post('/api/v1/imports/salary-structures/commit').set(bearer(finance)).attach('file', file, 's.csv').expect(200);
    expect(committed.body.data.created).toBe(1);

    const structure = await prisma.salaryStructure.findFirstOrThrow({ where: { employee: { employeeCode: code } }, orderBy: { effectiveFrom: 'desc' } });
    expect(Number(structure.grossSalary)).toBe(50000);
    expect(structure.autoStatutory).toBe(true);
    // Kiran opted out of PF in the employee import.
    expect(Number(structure.pf)).toBe(0);
  });

  it('counts leave days against the employee’s shift weekly offs', async () => {
    // Nisha works the seeded six-day Morning shift, so Saturday is a working day for her.
    const nisha = await login({ email: 'nisha@superlink.local', password: env.SEED_DEFAULT_PASSWORD });
    const holidays = new Set((await prisma.holiday.findMany({ select: { date: true } })).map((holiday) => toDateInputValue(holiday.date)));
    let friday = addUtcDays(startOfUtcDay(new Date()), 10);
    while (friday.getUTCDay() !== 5 || holidays.has(toDateInputValue(friday)) || holidays.has(toDateInputValue(addUtcDays(friday, 1)))) {
      friday = addUtcDays(friday, 1);
    }
    const sickLeave = await prisma.leaveType.findUniqueOrThrow({ where: { code: 'SL' } });

    const applied = await request(app)
      .post('/api/v1/leaves')
      .set(bearer(nisha))
      .send({ leaveTypeId: sickLeave.id, startDate: toDateInputValue(friday), endDate: toDateInputValue(addUtcDays(friday, 2)), reason: 'Family function out of town' })
      .expect(201);
    // Friday + Saturday count; Sunday is her weekly off.
    expect(applied.body.data.totalDays).toBe(2);
  });
});
