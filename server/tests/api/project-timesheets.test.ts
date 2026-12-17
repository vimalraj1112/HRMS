import request from 'supertest';
import { beforeAll, describe, expect, it } from 'vitest';
import { env } from '../../src/config/env';
import { addUtcDays, startOfUtcDay, toDateInputValue } from '../../src/utils/workdays';
import { db as prisma } from '../helpers/db';
import { ACCOUNTS, app, login, type LoginResult } from '../helpers/testApp';

const bearer = (session: LoginResult) => ({ Authorization: `Bearer ${session.accessToken}` });

const SUPPORT_MANAGER = { email: 'manager.support@superlink.local', password: env.SEED_DEFAULT_PASSWORD };

interface Line {
  projectId: string;
  project: { code: string };
  billingType: string;
  description: string | null;
  status: string;
  editable: boolean;
  decisionNote: string | null;
  days: Record<string, number>;
  totalMinutes: number;
}

interface Week {
  week: { id: string | null; start: string; status: string };
  days: { date: string; loggedMinutes: number }[];
  lines: Line[];
  totals: { billableMinutes: number; nonBillableMinutes: number; exceptionalMinutes: number; totalMinutes: number };
  projects: { id: string; code: string }[];
}

interface ApprovalItem {
  weekId: string;
  projectId: string;
  weekStart: string;
  employee: { id: string };
  project: { code: string };
  status: string;
  totals: Week['totals'];
}

/** Monday two weeks ago: inside the seeded projects' dates, clear of other tests. */
function mondayWeeksAgo(weeks: number): Date {
  const today = startOfUtcDay(new Date());
  const monday = addUtcDays(today, -((today.getUTCDay() + 6) % 7));
  return addUtcDays(monday, -7 * weeks);
}

describe('project timesheets', () => {
  let hrAdmin: LoginResult;
  let finance: LoginResult;
  let engManager: LoginResult; // manages ENG-PORTAL and ENG-INT
  let supManager: LoginResult; // manages SUP-AMC
  let ananya: LoginResult; // member of ENG-PORTAL and SUP-AMC
  let vikram: LoginResult; // member of ENG-PORTAL and ENG-INT
  let project: Record<'portal' | 'amc' | 'internal', string>;

  const monday = mondayWeeksAgo(2);
  const weekStart = toDateInputValue(monday);
  const day = (offset: number) => toDateInputValue(addUtcDays(monday, offset));

  const getWeek = async (session: LoginResult, query = '') =>
    (await request(app).get(`/api/v1/timesheets/entries/week?weekOf=${weekStart}${query}`).set(bearer(session)).expect(200))
      .body.data as Week;

  const save = (session: LoginResult, lines: unknown[], week = weekStart) =>
    request(app).put('/api/v1/timesheets/entries/week').set(bearer(session)).send({ weekStart: week, lines });

  const approvals = async (session: LoginResult, query = '') =>
    (await request(app).get(`/api/v1/timesheets/approvals?weekOf=${weekStart}${query}`).set(bearer(session)).expect(200))
      .body.data as ApprovalItem[];

  const decide = (session: LoginResult, items: { weekId: string; projectId: string }[], action: string, note?: string) =>
    request(app).post('/api/v1/timesheets/approvals/decide').set(bearer(session)).send({ items, action, note });

  const lineOf = (week: Week, code: string, billingType?: string) =>
    week.lines.find((line) => line.project.code === code && (!billingType || line.billingType === billingType));

  beforeAll(async () => {
    [hrAdmin, finance, engManager, supManager, ananya, vikram] = await Promise.all([
      login(ACCOUNTS.hrAdmin),
      login(ACCOUNTS.finance),
      login(ACCOUNTS.manager),
      login(SUPPORT_MANAGER),
      login(ACCOUNTS.employee),
      login(ACCOUNTS.employee2),
    ]);
    const byCode = async (code: string) => (await prisma.project.findFirstOrThrow({ where: { code } })).id;
    project = { portal: await byCode('ENG-PORTAL'), amc: await byCode('SUP-AMC'), internal: await byCode('ENG-INT') };
  });

  it('opens an empty week with the projects the employee can log time to', async () => {
    const week = await getWeek(ananya);
    expect(week.week.start).toBe(weekStart);
    expect(week.week.status).toBe('EMPTY');
    expect(week.days).toHaveLength(7);
    expect(week.projects.map((entry) => entry.code)).toEqual(expect.arrayContaining(['ENG-PORTAL', 'SUP-AMC']));
    expect(week.projects.map((entry) => entry.code)).not.toContain('ENG-INT');
  });

  it('validates lines before saving', async () => {
    // Exceptional time needs a reason.
    await save(ananya, [{ projectId: project.amc, billingType: 'EXCEPTIONAL', days: [{ date: day(5), minutes: 60 }] }]).expect(400);
    // Only projects one is a member of.
    await save(ananya, [{ projectId: project.internal, billingType: 'NON_BILLABLE', days: [{ date: day(0), minutes: 60 }] }]).expect(422);
    // Only days inside the week.
    await save(ananya, [{ projectId: project.portal, billingType: 'BILLABLE', days: [{ date: day(7), minutes: 60 }] }]).expect(400);
    // The week starts on a Monday.
    await save(ananya, [], day(1)).expect(400);
    // No more than 24 hours a day across lines.
    await save(ananya, [
      { projectId: project.portal, billingType: 'BILLABLE', days: [{ date: day(0), minutes: 900 }] },
      { projectId: project.amc, billingType: 'BILLABLE', days: [{ date: day(0), minutes: 600 }] },
    ]).expect(422);
  });

  it('saves a draft with billable, non-billable and exceptional lines', async () => {
    const res = await save(ananya, [
      {
        projectId: project.portal,
        billingType: 'BILLABLE',
        description: 'Checkout redesign',
        days: [0, 1, 2].map((offset) => ({ date: day(offset), minutes: 480 })),
      },
      { projectId: project.portal, billingType: 'NON_BILLABLE', description: 'Sprint planning', days: [{ date: day(3), minutes: 120 }] },
      { projectId: project.amc, billingType: 'EXCEPTIONAL', description: 'Weekend outage call', days: [{ date: day(5), minutes: 180 }] },
    ]).expect(200);

    const week = res.body.data as Week;
    expect(week.week.status).toBe('DRAFT');
    expect(week.lines).toHaveLength(3);
    expect(week.totals).toEqual({ billableMinutes: 1440, nonBillableMinutes: 120, exceptionalMinutes: 180, totalMinutes: 1740 });
    expect(week.days[0]?.loggedMinutes).toBe(480);
    expect(lineOf(week, 'ENG-PORTAL', 'BILLABLE')?.days[day(1)]).toBe(480);
  });

  it('keeps drafts out of the approval queue', async () => {
    expect(await approvals(engManager)).toEqual([]);
  });

  it('submits the week and notifies each project manager', async () => {
    const before = await prisma.notification.count({ where: { title: 'Timesheet waiting for approval' } });

    const res = await request(app).post('/api/v1/timesheets/entries/week/submit').set(bearer(ananya)).send({ weekStart }).expect(200);
    expect((res.body.data as Week).week.status).toBe('SUBMITTED');

    const managerUsers = await prisma.user.findMany({
      where: { email: { in: [ACCOUNTS.manager.email, SUPPORT_MANAGER.email] } },
      select: { id: true },
    });
    const notified = await prisma.notification.findMany({
      where: { title: 'Timesheet waiting for approval', userId: { in: managerUsers.map((user) => user.id) } },
    });
    expect(notified).toHaveLength(2);
    expect(await prisma.notification.count({ where: { title: 'Timesheet waiting for approval' } })).toBe(before + 2);

    // Nothing left to submit.
    await request(app).post('/api/v1/timesheets/entries/week/submit').set(bearer(ananya)).send({ weekStart }).expect(422);
  });

  it('locks submitted lines', async () => {
    await save(ananya, [{ projectId: project.portal, billingType: 'BILLABLE', days: [{ date: day(4), minutes: 60 }] }]).expect(409);
  });

  it("shows each manager only their own project's lines", async () => {
    const eng = await approvals(engManager);
    expect(eng).toHaveLength(1);
    expect(eng[0]?.project.code).toBe('ENG-PORTAL');
    expect(eng[0]?.employee.id).toBe(ananya.employeeId);
    expect(eng[0]?.totals).toMatchObject({ billableMinutes: 1440, nonBillableMinutes: 120, totalMinutes: 1560 });

    const sup = await approvals(supManager);
    expect(sup.map((item) => item.project.code)).toEqual(['SUP-AMC']);

    // Someone who manages nothing sees nothing.
    expect(await approvals(vikram)).toEqual([]);

    // HR sees both.
    expect((await approvals(hrAdmin)).map((item) => item.project.code).sort()).toEqual(['ENG-PORTAL', 'SUP-AMC']);
  });

  it("lets a manager decide only their own project's time", async () => {
    const [amc] = await approvals(supManager);
    await decide(engManager, [{ weekId: amc!.weekId, projectId: amc!.projectId }], 'APPROVE').expect(403);
    await decide(vikram, [{ weekId: amc!.weekId, projectId: amc!.projectId }], 'APPROVE').expect(403);
  });

  it('approves one project and rejects the other with a reason', async () => {
    const [portal] = await approvals(engManager);
    const [amc] = await approvals(supManager);

    await decide(engManager, [{ weekId: portal!.weekId, projectId: portal!.projectId }], 'APPROVE').expect(200);
    // A rejection needs a reason.
    await decide(supManager, [{ weekId: amc!.weekId, projectId: amc!.projectId }], 'REJECT').expect(400);
    await decide(supManager, [{ weekId: amc!.weekId, projectId: amc!.projectId }], 'REJECT', 'Add the incident number').expect(200);
    // Already decided.
    await decide(engManager, [{ weekId: portal!.weekId, projectId: portal!.projectId }], 'APPROVE').expect(409);

    const week = await getWeek(ananya);
    expect(week.week.status).toBe('REJECTED');
    expect(lineOf(week, 'ENG-PORTAL', 'BILLABLE')).toMatchObject({ status: 'APPROVED', editable: false });
    expect(lineOf(week, 'SUP-AMC')).toMatchObject({ status: 'REJECTED', editable: true, decisionNote: 'Add the incident number' });

    const rejected = await prisma.notification.count({
      where: { title: 'Timesheet rejected', employeeId: ananya.employeeId ?? undefined },
    });
    expect(rejected).toBeGreaterThanOrEqual(1);
  });

  it('lets the employee fix and resubmit rejected time while approved time stays locked', async () => {
    // Approved lines cannot be touched.
    await save(ananya, [
      { projectId: project.portal, billingType: 'BILLABLE', days: [{ date: day(4), minutes: 60 }] },
    ]).expect(409);

    const fixed = await save(ananya, [
      { projectId: project.amc, billingType: 'EXCEPTIONAL', description: 'Weekend outage call INC-4821', days: [{ date: day(5), minutes: 240 }] },
    ]).expect(200);
    const week = fixed.body.data as Week;
    expect(lineOf(week, 'ENG-PORTAL', 'BILLABLE')?.status).toBe('APPROVED');
    expect(lineOf(week, 'SUP-AMC')).toMatchObject({ status: 'DRAFT', totalMinutes: 240 });
    expect(week.totals.totalMinutes).toBe(1440 + 120 + 240);

    await request(app).post('/api/v1/timesheets/entries/week/submit').set(bearer(ananya)).send({ weekStart }).expect(200);
    const [amc] = await approvals(supManager);
    await decide(supManager, [{ weekId: amc!.weekId, projectId: amc!.projectId }], 'APPROVE').expect(200);

    expect((await getWeek(ananya)).week.status).toBe('APPROVED');
    expect(await approvals(supManager, '&status=APPROVED')).toHaveLength(1);
  });

  it("controls who can open someone else's timesheet", async () => {
    const query = `&employeeId=${ananya.employeeId}`;
    await request(app).get(`/api/v1/timesheets/entries/week?weekOf=${weekStart}${query}`).set(bearer(vikram)).expect(403);
    // The project manager of one of her projects, and HR, can.
    expect((await getWeek(supManager, query)).lines.length).toBeGreaterThan(0);
    expect((await getWeek(hrAdmin, query)).week.status).toBe('APPROVED');
  });

  it("sends a manager's time on their own project to HR, not to themselves", async () => {
    await request(app)
      .post(`/api/v1/projects/${project.internal}/members`)
      .set(bearer(hrAdmin))
      .send({ members: [{ employeeId: engManager.employeeId }] })
      .expect(200);

    await save(engManager, [
      { projectId: project.internal, billingType: 'NON_BILLABLE', days: [{ date: day(0), minutes: 300 }] },
    ]).expect(200);
    await request(app).post('/api/v1/timesheets/entries/week/submit').set(bearer(engManager)).send({ weekStart }).expect(200);

    // Not in her own queue, and she cannot approve it.
    expect((await approvals(engManager)).some((item) => item.employee.id === engManager.employeeId)).toBe(false);
    const own = (await approvals(hrAdmin)).find((item) => item.employee.id === engManager.employeeId);
    expect(own).toBeDefined();
    await decide(engManager, [{ weekId: own!.weekId, projectId: own!.projectId }], 'APPROVE').expect(403);
    await decide(hrAdmin, [{ weekId: own!.weekId, projectId: own!.projectId }], 'APPROVE').expect(200);
  });

  it('reports approved hours by department, project and employee', async () => {
    const range = `from=${weekStart}&to=${day(6)}`;
    const res = await request(app).get(`/api/v1/reports/utilisation?${range}`).set(bearer(hrAdmin)).expect(200);
    const rows = res.body.data.rows as {
      section: string;
      department: string;
      project: string;
      name: string;
      billableHours: number;
      nonBillableHours: number;
      exceptionalHours: number;
      totalHours: number;
      billablePercent: number;
    }[];

    const portal = rows.find((row) => row.section === 'Project' && row.project.startsWith('ENG-PORTAL'));
    expect(portal).toMatchObject({ department: 'Engineering', billableHours: 24, nonBillableHours: 2, totalHours: 26 });
    expect(portal?.billablePercent).toBeCloseTo(92.31, 1);

    const amc = rows.find((row) => row.section === 'Project' && row.project.startsWith('SUP-AMC'));
    expect(amc).toMatchObject({ department: 'Customer Support', exceptionalHours: 4, totalHours: 4 });

    const ananyaRow = rows.find((row) => row.section === 'Employee' && row.project.startsWith('ENG-PORTAL') && row.name.includes('Ananya'));
    expect(ananyaRow?.totalHours).toBe(26);

    expect(res.body.data.summary).toMatchObject({ totalHours: 26 + 4 + 5, pendingApprovalHours: 0 });

    // Finance can run it too; employees cannot. CSV export works.
    await request(app).get(`/api/v1/reports/utilisation?${range}`).set(bearer(finance)).expect(200);
    await request(app).get(`/api/v1/reports/utilisation?${range}`).set(bearer(ananya)).expect(403);
    const csv = await request(app).get(`/api/v1/reports/export?report=utilisation&${range}`).set(bearer(finance)).expect(200);
    expect(csv.headers['content-type']).toContain('text/csv');
    expect(csv.text).toContain('ENG-PORTAL - Client Portal Rebuild');
  });

  it('will not delete a project that has time logged to it', async () => {
    await request(app).delete(`/api/v1/projects/${project.portal}`).set(bearer(hrAdmin)).expect(409);
  });
});
