import request from 'supertest';
import { beforeAll, describe, expect, it } from 'vitest';
import { env } from '../../src/config/env';
import { prisma } from '../../src/config/prisma';
import { addUtcDays, startOfUtcDay, toDateInputValue } from '../../src/utils/workdays';
import { ACCOUNTS, app, login, type LoginResult } from '../helpers/testApp';

const bearer = (session: LoginResult) => ({ Authorization: `Bearer ${session.accessToken}` });

/** An account no other test file uses. */
const WORKER = { email: 'rohit@superlink.local', password: env.SEED_DEFAULT_PASSWORD };

describe('sandwich rule and letters', () => {
  let hrAdmin: LoginResult;
  let worker: LoginResult;

  beforeAll(async () => {
    [hrAdmin, worker] = await Promise.all([login(ACCOUNTS.hrAdmin), login(WORKER)]);
  });

  it('counts the weekend between leave days when the sandwich rule is on', async () => {
    const created = await request(app)
      .post('/api/v1/leave-types')
      .set(bearer(hrAdmin))
      .send({ name: 'Sandwich leave', code: 'SWL', annualQuota: 20, sandwichRule: true })
      .expect(201);
    expect(created.body.data.sandwichRule).toBe(true);

    // A Friday to Monday request with no holidays in between.
    const holidays = new Set((await prisma.holiday.findMany({ select: { date: true } })).map((holiday) => toDateInputValue(holiday.date)));
    let friday = addUtcDays(startOfUtcDay(new Date()), 10);
    const clear = (day: Date) => [0, 1, 2, 3].every((offset) => !holidays.has(toDateInputValue(addUtcDays(day, offset))));
    while (friday.getUTCDay() !== 5 || !clear(friday) || friday.getUTCFullYear() !== addUtcDays(friday, 3).getUTCFullYear()) {
      friday = addUtcDays(friday, 1);
    }
    const applied = await request(app)
      .post('/api/v1/leaves')
      .set(bearer(worker))
      .send({ leaveTypeId: created.body.data.id, startDate: toDateInputValue(friday), endDate: toDateInputValue(addUtcDays(friday, 3)), reason: 'Long weekend trip' })
      .expect(201);
    expect(applied.body.data.totalDays).toBe(4);
  });

  it('issues letters as PDFs for HR', async () => {
    const pdf = (response: request.Response, callback: (error: Error | null, body: Buffer) => void) => {
      const chunks: Buffer[] = [];
      const stream = response as unknown as NodeJS.ReadableStream;
      stream.on('data', (chunk: Buffer) => chunks.push(chunk));
      stream.on('end', () => callback(null, Buffer.concat(chunks)));
    };
    const id = worker.employeeId as string;
    const res = await request(app).get(`/api/v1/employees/${id}/letters/employment`).set(bearer(hrAdmin)).buffer(true).parse(pdf).expect(200);
    expect(res.headers['content-type']).toBe('application/pdf');
    expect((res.body as Buffer).subarray(0, 4).toString()).toBe('%PDF');

    await request(app).get(`/api/v1/employees/${id}/letters/relieving`).set(bearer(hrAdmin)).expect(422);
    await request(app).get(`/api/v1/employees/${id}/letters/employment`).set(bearer(worker)).expect(403);
    await request(app).get(`/api/v1/employees/${id}/letters/salary`).set(bearer(hrAdmin)).expect(400);
  });
});
