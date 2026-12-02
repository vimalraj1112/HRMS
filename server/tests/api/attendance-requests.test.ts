import request from 'supertest';
import { beforeAll, describe, expect, it } from 'vitest';
import { env } from '../../src/config/env';
import { prisma } from '../../src/config/prisma';
import { addUtcDays, startOfUtcDay, toDateInputValue } from '../../src/utils/workdays';
import { ACCOUNTS, app, login, type LoginResult } from '../helpers/testApp';

const bearer = (session: LoginResult) => ({ Authorization: `Bearer ${session.accessToken}` });

/** An employee no other test file uses, so corrections to their days affect nothing else. */
const WORKER = { email: 'aman@superlink.local', password: env.SEED_DEFAULT_PASSWORD };

interface RequestRow {
  id: string;
  status: string;
  date: string;
  current: { checkIn: string | null; checkOut: string | null } | null;
}

describe('/api/v1/attendance-requests', () => {
  let worker: LoginResult;
  let manager: LoginResult;
  let otherManager: LoginResult;
  let hrAdmin: LoginResult;
  const today = startOfUtcDay(new Date());

  /** The most recent weekday at least `back` days ago. */
  const weekdayBack = (back: number) => {
    let day = addUtcDays(today, -back);
    while (day.getUTCDay() === 0 || day.getUTCDay() === 6) day = addUtcDays(day, -1);
    return toDateInputValue(day);
  };

  beforeAll(async () => {
    worker = await login(WORKER);
    const employee = await prisma.employee.findUniqueOrThrow({
      where: { id: worker.employeeId as string },
      select: { manager: { select: { user: { select: { email: true } } } } },
    });
    const managerEmail = employee.manager?.user?.email;
    if (!managerEmail) throw new Error('The seeded worker needs a manager with an account');
    [manager, hrAdmin] = await Promise.all([login({ email: managerEmail, password: env.SEED_DEFAULT_PASSWORD }), login(ACCOUNTS.hrAdmin)]);
    const other = managerEmail === ACCOUNTS.manager.email ? { email: 'manager.support@superlink.local', password: env.SEED_DEFAULT_PASSWORD } : ACCOUNTS.manager;
    otherManager = await login(other);
  });

  it('validates the requested day and times', async () => {
    const future = toDateInputValue(addUtcDays(today, 2));
    await request(app).post('/api/v1/attendance-requests').set(bearer(worker)).send({ date: future, checkIn: '09:30', reason: 'Testing future' }).expect(422);
    await request(app)
      .post('/api/v1/attendance-requests')
      .set(bearer(worker))
      .send({ date: toDateInputValue(addUtcDays(today, -45)), checkIn: '09:30', reason: 'Too far back' })
      .expect(422);
    await request(app).post('/api/v1/attendance-requests').set(bearer(worker)).send({ date: weekdayBack(3), reason: 'No times given' }).expect(400);
    await request(app).post('/api/v1/attendance-requests').set(bearer(worker)).send({ date: weekdayBack(3), checkIn: '09:30', reason: 'x' }).expect(400);
    await request(app)
      .post('/api/v1/attendance-requests')
      .set(bearer(worker))
      .send({ date: weekdayBack(3), checkIn: '18:00', checkOut: '09:00', reason: 'Backwards times' })
      .expect(422);
  });

  it('lets an employee ask, and their manager approve, a correction', async () => {
    const date = weekdayBack(3);
    const created = await request(app)
      .post('/api/v1/attendance-requests')
      .set(bearer(worker))
      .send({ date, checkIn: '09:30', checkOut: '19:30', reason: 'Forgot to clock out after the release' })
      .expect(201);
    const id = (created.body.data as RequestRow).id;
    expect((created.body.data as RequestRow).status).toBe('PENDING');

    await request(app)
      .post('/api/v1/attendance-requests')
      .set(bearer(worker))
      .send({ date, checkOut: '20:00', reason: 'Second request same day' })
      .expect(409);

    const notice = await prisma.notification.findFirst({ where: { employeeId: manager.employeeId, entityId: id } });
    expect(notice?.title).toMatch(/Attendance correction/);

    // Only the right approvers see and decide it.
    const inbox = await request(app).get('/api/v1/attendance-requests/inbox').set(bearer(manager)).expect(200);
    expect((inbox.body.data as RequestRow[]).some((row) => row.id === id)).toBe(true);
    const otherInbox = await request(app).get('/api/v1/attendance-requests/inbox').set(bearer(otherManager)).expect(200);
    expect((otherInbox.body.data as RequestRow[]).some((row) => row.id === id)).toBe(false);
    await request(app).get('/api/v1/attendance-requests/inbox').set(bearer(worker)).expect(403);
    await request(app).post(`/api/v1/attendance-requests/${id}/decision`).set(bearer(otherManager)).send({ decision: 'APPROVE' }).expect(403);

    const dashboard = await request(app).get('/api/v1/dashboard').set(bearer(manager)).expect(200);
    expect(dashboard.body.data.attendanceCorrections.pending).toBeGreaterThan(0);

    await request(app).post(`/api/v1/attendance-requests/${id}/decision`).set(bearer(manager)).send({ decision: 'REJECT' }).expect(400);
    const approved = await request(app)
      .post(`/api/v1/attendance-requests/${id}/decision`)
      .set(bearer(manager))
      .send({ decision: 'APPROVE', remark: 'Confirmed with the team' })
      .expect(200);
    expect((approved.body.data as RequestRow).status).toBe('APPROVED');

    const day = await prisma.attendance.findUniqueOrThrow({
      where: { employeeId_date: { employeeId: worker.employeeId as string, date: new Date(`${date}T00:00:00.000Z`) } },
    });
    expect(day.status).toBe('PRESENT');
    expect(day.totalMinutes).toBe(600);
    expect(day.overtimeMinutes).toBe(120);
    expect(day.isCorrected).toBe(true);
    expect(day.correctedById).toBe(manager.employeeId);

    await request(app).post(`/api/v1/attendance-requests/${id}/decision`).set(bearer(manager)).send({ decision: 'APPROVE' }).expect(409);

    const mine = await request(app).get('/api/v1/attendance-requests/my').set(bearer(worker)).expect(200);
    expect((mine.body.data as RequestRow[]).find((row) => row.id === id)?.current).toEqual({ checkIn: '09:30', checkOut: '19:30', status: 'PRESENT' });
  });

  it('credits comp-off when HR approves work on a weekly off', async () => {
    let sunday = addUtcDays(today, -1);
    while (sunday.getUTCDay() !== 0) sunday = addUtcDays(sunday, -1);
    const date = toDateInputValue(sunday);

    const created = await request(app)
      .post('/api/v1/attendance-requests')
      .set(bearer(worker))
      .send({ date, checkIn: '10:00', checkOut: '19:00', reason: 'Weekend production support' })
      .expect(201);
    await request(app)
      .post(`/api/v1/attendance-requests/${(created.body.data as RequestRow).id}/decision`)
      .set(bearer(hrAdmin))
      .send({ decision: 'APPROVE' })
      .expect(200);

    const day = await prisma.attendance.findUniqueOrThrow({
      where: { employeeId_date: { employeeId: worker.employeeId as string, date: sunday } },
      select: { id: true, compOff: { select: { days: true } } },
    });
    expect(Number(day.compOff?.days)).toBe(1);
  });

  it('declines with a reason, and lets employees cancel their own pending request', async () => {
    const declined = await request(app)
      .post('/api/v1/attendance-requests')
      .set(bearer(worker))
      .send({ date: weekdayBack(6), checkIn: '08:00', reason: 'Came in early' })
      .expect(201);
    const rejected = await request(app)
      .post(`/api/v1/attendance-requests/${(declined.body.data as RequestRow).id}/decision`)
      .set(bearer(manager))
      .send({ decision: 'REJECT', remark: 'Badge records show 09:40' })
      .expect(200);
    expect((rejected.body.data as RequestRow).status).toBe('REJECTED');

    const pending = await request(app)
      .post('/api/v1/attendance-requests')
      .set(bearer(worker))
      .send({ date: weekdayBack(8), checkOut: '19:15', reason: 'Stayed late for the audit' })
      .expect(201);
    const pendingId = (pending.body.data as RequestRow).id;
    await request(app).post(`/api/v1/attendance-requests/${pendingId}/cancel`).set(bearer(manager)).expect(404);
    const cancelled = await request(app).post(`/api/v1/attendance-requests/${pendingId}/cancel`).set(bearer(worker)).expect(200);
    expect((cancelled.body.data as RequestRow).status).toBe('CANCELLED');
    await request(app).post(`/api/v1/attendance-requests/${pendingId}/cancel`).set(bearer(worker)).expect(409);
  });
});
