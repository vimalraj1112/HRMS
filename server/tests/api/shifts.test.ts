import request from 'supertest';
import { beforeAll, describe, expect, it } from 'vitest';
import { env } from '../../src/config/env';
import { prisma } from '../../src/config/prisma';
import { addUtcDays, toDateInputValue, toUtcDate } from '../../src/utils/workdays';
import { ACCOUNTS, app, login, type LoginResult } from '../helpers/testApp';

const bearer = (session: LoginResult) => ({ Authorization: `Bearer ${session.accessToken}` });

/** Accounts no other test file signs in with, so changing their shift is safe. */
const DAY_WORKER = { email: 'pooja@superlink.local', password: env.SEED_DEFAULT_PASSWORD };
const NIGHT_WORKER = { email: 'lakshmi@superlink.local', password: env.SEED_DEFAULT_PASSWORD };

interface ShiftRow {
  id: string;
  name: string;
  code: string;
  isDefault: boolean;
  isActive: boolean;
  lateAfter: string;
  expectedWorkMinutes: number;
  overnight: boolean;
  assignedCount: number;
}

describe('/api/v1/shifts', () => {
  let hrAdmin: LoginResult;
  let manager: LoginResult;
  let employee: LoginResult;
  let dayWorker: LoginResult;
  let officeToday: string;
  let earlyShiftId: string;

  beforeAll(async () => {
    [hrAdmin, manager, employee, dayWorker] = await Promise.all([
      login(ACCOUNTS.hrAdmin),
      login(ACCOUNTS.manager),
      login(ACCOUNTS.employee),
      login(DAY_WORKER),
    ]);
    const today = await request(app).get('/api/v1/attendance/my/today').set(bearer(dayWorker)).expect(200);
    officeToday = today.body.data.date as string;
  });

  it('lists shifts for everyone with derived timings', async () => {
    const res = await request(app).get('/api/v1/shifts').set(bearer(employee)).expect(200);
    const shifts = res.body.data as ShiftRow[];
    const general = shifts.find((shift) => shift.code === 'GEN');
    expect(general).toMatchObject({ isDefault: true, lateAfter: '09:45', expectedWorkMinutes: 480, overnight: false });
    expect(shifts.find((shift) => shift.code === 'NGT')?.overnight).toBe(true);
    expect(shifts.filter((shift) => shift.isDefault)).toHaveLength(1);
    // Everyone without an assignment counts towards the default shift.
    expect(general?.assignedCount).toBeGreaterThan(0);
  });

  it('lets only HR manage shifts and validates the timings', async () => {
    const body = { name: 'Early bird', code: 'early', startTime: '00:00', endTime: '08:00', breakMinutes: 30, graceMinutes: 0, halfDayMinutes: 200 };

    await request(app).post('/api/v1/shifts').set(bearer(employee)).send(body).expect(403);
    await request(app).post('/api/v1/shifts').set(bearer(manager)).send(body).expect(403);
    await request(app)
      .post('/api/v1/shifts')
      .set(bearer(hrAdmin))
      .send({ ...body, halfDayMinutes: 600 })
      .expect(400);
    await request(app)
      .post('/api/v1/shifts')
      .set(bearer(hrAdmin))
      .send({ ...body, endTime: '00:00' })
      .expect(400);

    const created = await request(app).post('/api/v1/shifts').set(bearer(hrAdmin)).send(body).expect(201);
    const shift = created.body.data as ShiftRow;
    expect(shift.code).toBe('EARLY');
    expect(shift.isDefault).toBe(false);
    expect(shift.expectedWorkMinutes).toBe(450);
    earlyShiftId = shift.id;

    await request(app).post('/api/v1/shifts').set(bearer(hrAdmin)).send(body).expect(409);
  });

  it('assigns employees from a date and shows it on the roster', async () => {
    await request(app)
      .post('/api/v1/shifts/assign')
      .set(bearer(manager))
      .send({ shiftId: earlyShiftId, employeeIds: [dayWorker.employeeId], effectiveFrom: officeToday })
      .expect(403);

    const assigned = await request(app)
      .post('/api/v1/shifts/assign')
      .set(bearer(hrAdmin))
      .send({ shiftId: earlyShiftId, employeeIds: [dayWorker.employeeId], effectiveFrom: officeToday })
      .expect(200);
    expect(assigned.body.data.assigned).toBe(1);

    const mine = await request(app).get('/api/v1/shifts/my').set(bearer(dayWorker)).expect(200);
    expect(mine.body.data.code).toBe('EARLY');

    // A change scheduled for next week shows as upcoming without replacing today's shift.
    const general = (await prisma.shift.findUniqueOrThrow({ where: { code: 'GEN' } })).id;
    const nextWeek = toDateInputValue(addUtcDays(toUtcDate(officeToday), 7));
    await request(app)
      .post('/api/v1/shifts/assign')
      .set(bearer(hrAdmin))
      .send({ shiftId: general, employeeIds: [dayWorker.employeeId], effectiveFrom: nextWeek })
      .expect(200);

    const roster = await request(app).get('/api/v1/shifts/roster?search=Pooja').set(bearer(hrAdmin)).expect(200);
    const row = (roster.body.data as Array<{ id: string; shift: ShiftRow; isDefault: boolean; upcoming: { effectiveFrom: string } | null }>)[0];
    expect(row?.shift.code).toBe('EARLY');
    expect(row?.isDefault).toBe(false);
    expect(row?.upcoming?.effectiveFrom).toBe(nextWeek);

    const history = await request(app).get(`/api/v1/shifts/assignments?employeeId=${dayWorker.employeeId}`).set(bearer(hrAdmin)).expect(200);
    expect(history.body.data).toHaveLength(2);

    // Managers only see their own team on the roster; employees cannot see it at all.
    const teamRoster = await request(app).get('/api/v1/shifts/roster?limit=100').set(bearer(manager)).expect(200);
    expect((teamRoster.body.data as Array<{ id: string }>).some((entry) => entry.id === dayWorker.employeeId)).toBe(false);
    await request(app).get('/api/v1/shifts/roster').set(bearer(employee)).expect(403);
  });

  it('judges clock-in against the employee shift', async () => {
    const today = await request(app).get('/api/v1/attendance/my/today').set(bearer(dayWorker)).expect(200);
    expect(today.body.data.policy).toMatchObject({ shiftName: 'Early bird', officeStart: '00:00', lateAfter: '00:00', graceMinutes: 0 });

    const clockedIn = await request(app).post('/api/v1/attendance/clock-in').set(bearer(dayWorker)).expect(201);
    const row = clockedIn.body.data as { status: string; lateMinutes: number; shift: { code: string } };
    expect(row.shift.code).toBe('EARLY');
    // Any time after midnight is past a 00:00 start with no grace.
    if (row.lateMinutes > 0) expect(row.status).toBe('LATE');

    const clockedOut = await request(app).post('/api/v1/attendance/clock-out').set(bearer(dayWorker)).expect(200);
    expect(clockedOut.body.data.overtimeMinutes).toBe(0);
    expect(clockedOut.body.data.status).toBe('HALF_DAY');
  });

  it('clocks out an overnight shift on the following day', async () => {
    const nightWorker = await login(NIGHT_WORKER);
    const nightShift = await prisma.shift.findUniqueOrThrow({ where: { code: 'NGT' } });
    const lastWeek = toDateInputValue(addUtcDays(toUtcDate(officeToday), -7));
    await request(app)
      .post('/api/v1/shifts/assign')
      .set(bearer(hrAdmin))
      .send({ shiftId: nightShift.id, employeeIds: [nightWorker.employeeId], effectiveFrom: lastWeek })
      .expect(200);

    // Last night's shift was clocked in at 22:05 and is still open.
    const yesterday = addUtcDays(toUtcDate(officeToday), -1);
    const checkIn = new Date(yesterday.getTime() + (22 * 60 + 5) * 60_000);
    const employeeId = nightWorker.employeeId as string;
    await prisma.attendance.deleteMany({ where: { employeeId, date: { gte: yesterday } } });
    await prisma.attendance.create({
      data: { employeeId, date: yesterday, checkIn, status: 'PRESENT', source: 'SYSTEM', shiftId: nightShift.id, lateMinutes: 0 },
    });

    const today = await request(app).get('/api/v1/attendance/my/today').set(bearer(nightWorker)).expect(200);
    expect(today.body.data.carriedOver).toBe(true);
    expect(today.body.data.policy.overnight).toBe(true);
    expect(today.body.data.missedClockOut).toBeNull();

    const blocked = await request(app).post('/api/v1/attendance/clock-in').set(bearer(nightWorker)).expect(409);
    expect(blocked.body.message).toMatch(/overnight/i);

    const out = await request(app).post('/api/v1/attendance/clock-out').set(bearer(nightWorker)).expect(200);
    expect((out.body.data.date as string).slice(0, 10)).toBe(toDateInputValue(yesterday));
    expect(out.body.data.totalMinutes).toBeGreaterThan(0);
  });

  it('keeps used shifts for history and protects the default', async () => {
    const general = await prisma.shift.findUniqueOrThrow({ where: { code: 'GEN' } });
    await request(app).delete(`/api/v1/shifts/${general.id}`).set(bearer(hrAdmin)).expect(422);
    await request(app).delete(`/api/v1/shifts/${earlyShiftId}`).set(bearer(hrAdmin)).expect(409);
    await request(app).patch(`/api/v1/shifts/${general.id}`).set(bearer(hrAdmin)).send({ isActive: false }).expect(422);

    const spare = await request(app)
      .post('/api/v1/shifts')
      .set(bearer(hrAdmin))
      .send({ name: 'Spare', code: 'SPARE', startTime: '12:00', endTime: '20:00' })
      .expect(201);
    await request(app).delete(`/api/v1/shifts/${(spare.body.data as ShiftRow).id}`).set(bearer(hrAdmin)).expect(200);

    // Making another shift the default moves the flag.
    await request(app).patch(`/api/v1/shifts/${earlyShiftId}`).set(bearer(hrAdmin)).send({ isDefault: true }).expect(200);
    const defaults = await prisma.shift.findMany({ where: { isDefault: true } });
    expect(defaults.map((shift) => shift.id)).toEqual([earlyShiftId]);
    await request(app).patch(`/api/v1/shifts/${general.id}`).set(bearer(hrAdmin)).send({ isDefault: true }).expect(200);
  });
});
