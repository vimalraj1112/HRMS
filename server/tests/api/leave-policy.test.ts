import request from 'supertest';
import { beforeAll, describe, expect, it } from 'vitest';
import { db as prisma } from '../helpers/db';
import { proratedQuota } from '../../src/modules/leave/leave.policy';
import { hashPassword } from '../../src/utils/password';
import { addUtcDays, startOfUtcDay, toDateInputValue } from '../../src/utils/workdays';
import { ACCOUNTS, app, login, type LoginResult } from '../helpers/testApp';

const bearer = (session: LoginResult) => ({ Authorization: `Bearer ${session.accessToken}` });

interface BalanceRow {
  allocated: number;
  earned: number;
  available: number;
  usableFrom: string | null;
  leaveType: { id: string; code: string; accrual: string; isCompOff: boolean };
}

const NEW_JOINER = { email: 'new.joiner@policy.test', password: 'Joiner@2026' };

describe('leave policies', () => {
  let hrAdmin: LoginResult;
  let finance: LoginResult;
  let joiner: LoginResult;
  let joiningDate: Date;
  const today = startOfUtcDay(new Date());
  const year = today.getUTCFullYear();

  const balances = async (session: LoginResult, forYear = year) => {
    const res = await request(app).get(`/api/v1/leave-balances/me?year=${forYear}`).set(bearer(session)).expect(200);
    return res.body.data.items as BalanceRow[];
  };

  beforeAll(async () => {
    [hrAdmin, finance] = await Promise.all([login(ACCOUNTS.hrAdmin), login(ACCOUNTS.finance)]);

    // Someone who joined ten days ago, created after the yearly balances were set up.
    joiningDate = addUtcDays(today, -10);
    const department = await prisma.department.findFirstOrThrow({ select: { id: true } });
    const employee = await prisma.employee.create({
      data: {
        employeeCode: 'POL001',
        firstName: 'New',
        lastName: 'Joiner',
        email: NEW_JOINER.email,
        joiningDate,
        departmentId: department.id,
      },
    });
    await prisma.user.create({
      data: { email: NEW_JOINER.email, passwordHash: await hashPassword(NEW_JOINER.password), role: 'EMPLOYEE', employeeId: employee.id },
    });
    joiner = await login(NEW_JOINER);
  });

  it('validates the new leave type settings', async () => {
    const base = { name: 'Policy check', code: 'POLX', annualQuota: 5 };
    await request(app).post('/api/v1/leave-types').set(bearer(hrAdmin)).send({ ...base, encashable: true }).expect(400);
    await request(app).post('/api/v1/leave-types').set(bearer(hrAdmin)).send({ ...base, isCompOff: true, accrual: 'MONTHLY' }).expect(400);

    const created = await request(app)
      .post('/api/v1/leave-types')
      .set(bearer(hrAdmin))
      .send({ ...base, name: 'Long service leave', code: 'LSL', probationMonths: 6, encashable: true, maxEncashDays: 3 })
      .expect(201);
    expect(created.body.data).toMatchObject({ probationMonths: 6, encashable: true, maxEncashDays: 3, accrual: 'UPFRONT' });
  });

  it('creates pro-rated balances automatically for a new joiner', async () => {
    const rows = await balances(joiner);
    const casual = rows.find((row) => row.leaveType.code === 'CL');
    expect(casual?.allocated).toBe(proratedQuota(12, year, joiningDate));

    const earned = rows.find((row) => row.leaveType.code === 'EL');
    expect(earned?.leaveType.accrual).toBe('MONTHLY');
    expect(earned?.earned).toBeLessThanOrEqual(earned?.allocated ?? 0);

    const longService = rows.find((row) => row.leaveType.code === 'LSL');
    expect(longService?.usableFrom).toBeTruthy();
  });

  it('blocks leave during its probation period', async () => {
    const longService = (await balances(joiner)).find((row) => row.leaveType.code === 'LSL');
    const start = toDateInputValue(addUtcDays(today, 20));
    const res = await request(app)
      .post('/api/v1/leaves')
      .set(bearer(joiner))
      .send({ leaveTypeId: longService?.leaveType.id, startDate: start, endDate: start, reason: 'Testing probation' })
      .expect(422);
    expect(res.body.message).toMatch(/can be taken from/);
  });

  it('limits monthly leave to what will have been earned', async () => {
    const earned = (await balances(joiner)).find((row) => row.leaveType.code === 'EL');
    let start = addUtcDays(today, 7);
    while (start.getUTCDay() !== 1) start = addUtcDays(start, 1);
    let end = addUtcDays(start, 11);
    // A leave cannot cross the year end: late in December, take the rest of the
    // year instead (Earned Leave needs only 3 days' notice).
    if (end.getUTCFullYear() !== start.getUTCFullYear() || start.getUTCFullYear() !== year) {
      start = addUtcDays(today, 3);
      while ([0, 6].includes(start.getUTCDay())) start = addUtcDays(start, 1);
      end = new Date(Date.UTC(start.getUTCFullYear(), 11, 31));
    }
    // Two working weeks, or the rest of the year, is far more than a new joiner will have earned by then.
    const res = await request(app)
      .post('/api/v1/leaves')
      .set(bearer(joiner))
      .send({ leaveTypeId: earned?.leaveType.id, startDate: toDateInputValue(start), endDate: toDateInputValue(end), reason: 'Long holiday plan' })
      .expect(422);
    expect(res.body.message).toMatch(/earned monthly/);
  });

  it('credits comp-off for weekly-off work and keeps it in step with corrections', async () => {
    let sunday = addUtcDays(today, -1);
    while (sunday.getUTCDay() !== 0) sunday = addUtcDays(sunday, -1);
    const compOff = (await balances(joiner)).find((row) => row.leaveType.isCompOff);
    expect(compOff?.allocated).toBe(0);
    const compOffYear = sunday.getUTCFullYear();
    const compOffBalance = async () => (await balances(joiner, compOffYear)).find((row) => row.leaveType.isCompOff)?.allocated;

    const marked = await request(app)
      .post('/api/v1/attendance')
      .set(bearer(hrAdmin))
      .send({ employeeId: joiner.employeeId, date: toDateInputValue(sunday), status: 'PRESENT', checkIn: '09:00', checkOut: '18:00' })
      .expect(201);
    const attendanceId = marked.body.data.id as string;
    expect(await compOffBalance()).toBe(1);
    expect(await prisma.compOffCredit.count({ where: { attendanceId } })).toBe(1);

    const notice = await prisma.notification.findFirst({ where: { employeeId: joiner.employeeId, title: { contains: 'credited' } } });
    expect(notice).not.toBeNull();

    await request(app).patch(`/api/v1/attendance/${attendanceId}`).set(bearer(hrAdmin)).send({ checkOut: '13:30' }).expect(200);
    expect(await compOffBalance()).toBe(0.5);

    await request(app).patch(`/api/v1/attendance/${attendanceId}`).set(bearer(hrAdmin)).send({ status: 'ABSENT' }).expect(200);
    expect(await compOffBalance()).toBe(0);
    expect(await prisma.compOffCredit.count({ where: { attendanceId } })).toBe(0);

    // Earn it again, then spend it: comp-off only allows what was earned.
    await request(app).patch(`/api/v1/attendance/${attendanceId}`).set(bearer(hrAdmin)).send({ status: 'PRESENT', checkIn: '09:00', checkOut: '18:00' }).expect(200);
    let start = addUtcDays(today, 3);
    while (start.getUTCDay() === 0 || start.getUTCDay() === 6) start = addUtcDays(start, 1);
    if (start.getUTCFullYear() !== compOffYear) return; // credit belongs to last year near New Year
    const typeId = compOff?.leaveType.id;
    const tooMuch = toDateInputValue(addUtcDays(start, 7));
    await request(app)
      .post('/api/v1/leaves')
      .set(bearer(joiner))
      .send({ leaveTypeId: typeId, startDate: toDateInputValue(start), endDate: tooMuch, reason: 'Using comp-off' })
      .expect(422);
    await request(app)
      .post('/api/v1/leaves')
      .set(bearer(joiner))
      .send({ leaveTypeId: typeId, startDate: toDateInputValue(start), endDate: toDateInputValue(start), reason: 'Using comp-off' })
      .expect(201);
  });

  it('records encashment at year end and pays it through payroll', async () => {
    const rollover = await request(app)
      .post(`/api/v1/leave-balances/rollover?fromYear=${year}&toYear=${year + 1}`)
      .set(bearer(hrAdmin))
      .expect(200);
    const encashed = rollover.body.data.encashed as Array<{ leaveTypeName: string; days: number }>;
    expect(encashed.length).toBeGreaterThan(0);
    expect(encashed.every((entry) => entry.days > 0 && entry.days <= 10)).toBe(true);
    const count = await prisma.leaveEncashment.count({ where: { year } });

    // Re-running the rollover does not record them twice.
    await request(app).post(`/api/v1/leave-balances/rollover?fromYear=${year}&toYear=${year + 1}`).set(bearer(hrAdmin)).expect(200);
    expect(await prisma.leaveEncashment.count({ where: { year } })).toBe(count);

    // Pay an older, already-recorded encashment in a past month's payroll.
    const employee = await prisma.employee.findFirstOrThrow({ where: { email: ACCOUNTS.employee.email }, select: { id: true } });
    const leaveType = await prisma.leaveType.findFirstOrThrow({ where: { code: 'EL' } });
    const payMonth = new Date(Date.UTC(year, today.getUTCMonth() - 3, 1));
    await prisma.leaveEncashment.create({
      data: { employeeId: employee.id, leaveTypeId: leaveType.id, year: payMonth.getUTCFullYear() - 1, days: 6, createdAt: addUtcDays(payMonth, -1) },
    });

    await request(app)
      .post('/api/v1/payroll/runs/process')
      .set(bearer(finance))
      .send({ year: payMonth.getUTCFullYear(), month: payMonth.getUTCMonth() + 1 })
      .expect(201);

    const payslip = await prisma.payslip.findUniqueOrThrow({
      where: { employeeId_month_year: { employeeId: employee.id, month: payMonth.getUTCMonth() + 1, year: payMonth.getUTCFullYear() } },
    });
    const structure = await prisma.salaryStructure.findFirstOrThrow({
      where: { employeeId: employee.id, effectiveFrom: { lte: payMonth } },
      orderBy: { effectiveFrom: 'desc' },
    });
    const expected = Math.round(((6 * Number(structure.basicSalary)) / 30) * 100) / 100;
    expect(Number(payslip.leaveEncashment)).toBe(expected);
    const earnings = ['basicSalary', 'hra', 'transportAllowance', 'medicalAllowance', 'otherAllowance', 'leaveEncashment'] as const;
    const sum = earnings.reduce((total, key) => total + Number(payslip[key]), 0);
    expect(Math.round(sum * 100) / 100).toBe(Number(payslip.grossSalary));

    const settled = await prisma.leaveEncashment.findFirstOrThrow({ where: { employeeId: employee.id, payslipId: payslip.id } });
    expect(Number(settled.amount)).toBe(expected);
    expect(settled.paidAt).not.toBeNull();
  });
});
