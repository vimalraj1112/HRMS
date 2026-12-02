import request from 'supertest';
import { beforeAll, describe, expect, it } from 'vitest';
import { prisma } from '../../src/config/prisma';
import { addUtcDays, startOfUtcDay, toDateInputValue } from '../../src/utils/workdays';
import { ACCOUNTS, app, login, type LoginResult } from '../helpers/testApp';

const bearer = (session: LoginResult) => ({ Authorization: `Bearer ${session.accessToken}` });

interface Task {
  id: string;
  title: string;
  owner: string;
  status: string;
  dueDate: string | null;
  assetAssignmentId: string | null;
  canComplete: boolean;
}

interface Checklist {
  id: string;
  kind: string;
  status: string;
  startDate: string;
  progress: { done: number; total: number };
  tasks: Task[];
  settlement: { total: number; finalMonth: { amount: number } } | null;
}

/** An employee no other test file uses, so their exit affects nothing else. */
const LEAVER_EMAIL = 'sameer@superlink.local';

describe('/api/v1/checklists', () => {
  let hrAdmin: LoginResult;
  let manager: LoginResult;
  let finance: LoginResult;
  let employee: LoginResult;
  const today = startOfUtcDay(new Date());

  beforeAll(async () => {
    [hrAdmin, manager, finance, employee] = await Promise.all([
      login(ACCOUNTS.hrAdmin),
      login(ACCOUNTS.manager),
      login(ACCOUNTS.finance),
      login(ACCOUNTS.employee),
    ]);
  });

  it('lets HR edit the templates', async () => {
    await request(app).get('/api/v1/checklists/templates').set(bearer(employee)).expect(403);
    const res = await request(app).get('/api/v1/checklists/templates').set(bearer(hrAdmin)).expect(200);
    const templates = res.body.data as Array<{ id: string; kind: string; items: Array<{ title: string; owner: string; dueOffsetDays: number }> }>;
    expect(templates.map((template) => template.kind).sort()).toEqual(['EXIT', 'ONBOARDING']);

    const onboarding = templates.find((template) => template.kind === 'ONBOARDING');
    if (!onboarding) throw new Error('missing template');
    const items = [...onboarding.items.map(({ title, owner, dueOffsetDays }) => ({ title, owner, dueOffsetDays })), { title: 'Book a buddy lunch', owner: 'MANAGER', dueOffsetDays: 2 }];
    const saved = await request(app).put(`/api/v1/checklists/templates/${onboarding.id}`).set(bearer(hrAdmin)).send({ name: 'Standard onboarding', items }).expect(200);
    expect(saved.body.data.items).toHaveLength(items.length);
    await request(app).put(`/api/v1/checklists/templates/${onboarding.id}`).set(bearer(hrAdmin)).send({ name: 'Empty', items: [] }).expect(400);
  });

  it('starts onboarding automatically for a new employee and routes tasks by owner', async () => {
    const joining = addUtcDays(today, 7);
    const created = await request(app)
      .post('/api/v1/employees')
      .set(bearer(hrAdmin))
      .send({ firstName: 'Onboard', lastName: 'Tester', email: 'onboard.tester@checklist.test', joiningDate: toDateInputValue(joining), managerId: manager.employeeId })
      .expect(201);
    const newEmployeeId = created.body.data.id as string;

    const list = await request(app).get('/api/v1/checklists?kind=ONBOARDING').set(bearer(hrAdmin)).expect(200);
    const summary = (list.body.data as Array<{ id: string; employee: { id: string } }>).find((row) => row.employee.id === newEmployeeId);
    expect(summary).toBeDefined();

    const detail = await request(app).get(`/api/v1/checklists/${summary?.id}`).set(bearer(hrAdmin)).expect(200);
    const checklist = detail.body.data as Checklist;
    expect(checklist.startDate).toBe(toDateInputValue(joining));
    expect(checklist.tasks.find((task) => task.title === 'Book a buddy lunch')?.dueDate).toBe(toDateInputValue(addUtcDays(joining, 2)));

    await request(app).post('/api/v1/checklists/onboarding').set(bearer(hrAdmin)).send({ employeeId: newEmployeeId }).expect(409);

    // The manager sees their steps, finance sees theirs, and neither can tick the other's.
    const managerTasks = await request(app).get('/api/v1/checklists/tasks/my').set(bearer(manager)).expect(200);
    const mine = (managerTasks.body.data as Array<Task & { checklist: { id: string } }>).filter((task) => task.checklist.id === checklist.id);
    expect(mine.length).toBeGreaterThan(0);
    expect(mine.every((task) => task.owner === 'MANAGER')).toBe(true);

    const hrTask = checklist.tasks.find((task) => task.owner === 'HR');
    const financeTask = checklist.tasks.find((task) => task.owner === 'FINANCE');
    await request(app).patch(`/api/v1/checklists/tasks/${hrTask?.id}`).set(bearer(manager)).send({ status: 'DONE' }).expect(403);
    await request(app).patch(`/api/v1/checklists/tasks/${mine[0]?.id}`).set(bearer(manager)).send({ status: 'SKIPPED' }).expect(403);
    await request(app).patch(`/api/v1/checklists/tasks/${mine[0]?.id}`).set(bearer(manager)).send({ status: 'DONE', note: 'Met the team' }).expect(200);
    await request(app).patch(`/api/v1/checklists/tasks/${financeTask?.id}`).set(bearer(finance)).send({ status: 'DONE' }).expect(200);

    // HR finishes the rest; the last task completes the checklist.
    let last = checklist;
    for (const task of checklist.tasks.filter((entry) => entry.id !== mine[0]?.id && entry.id !== financeTask?.id)) {
      const res = await request(app).patch(`/api/v1/checklists/tasks/${task.id}`).set(bearer(hrAdmin)).send({ status: task.owner === 'EMPLOYEE' ? 'SKIPPED' : 'DONE' }).expect(200);
      last = res.body.data as Checklist;
    }
    expect(last.status).toBe('COMPLETED');
    expect(last.progress.done).toBe(last.progress.total);
    await request(app).patch(`/api/v1/checklists/tasks/${hrTask?.id}`).set(bearer(hrAdmin)).send({ status: 'PENDING' }).expect(409);
  });

  it('runs an exit: notice status, asset return, settlement estimate and cancellation', async () => {
    const leaver = await prisma.employee.findUniqueOrThrow({ where: { email: LEAVER_EMAIL }, select: { id: true, status: true } });
    const asset = await prisma.asset.create({
      data: { assetTag: 'CHK-LAP-01', name: 'Exit test laptop', category: 'LAPTOP', status: 'ASSIGNED', assignedAt: new Date() },
    });
    const assignment = await prisma.assetAssignment.create({ data: { assetId: asset.id, employeeId: leaver.id } });

    const lastDay = toDateInputValue(addUtcDays(today, 20));
    await request(app).post('/api/v1/checklists/exit').set(bearer(manager)).send({ employeeId: leaver.id, lastWorkingDay: lastDay }).expect(403);
    const started = await request(app)
      .post('/api/v1/checklists/exit')
      .set(bearer(hrAdmin))
      .send({ employeeId: leaver.id, lastWorkingDay: lastDay, reason: 'Moving to another city' })
      .expect(201);
    const checklist = started.body.data as Checklist;
    expect(checklist.kind).toBe('EXIT');

    const updated = await prisma.employee.findUniqueOrThrow({ where: { id: leaver.id }, select: { status: true, exitDate: true } });
    expect(updated.status).toBe('ON_NOTICE');
    expect(updated.exitDate && toDateInputValue(updated.exitDate)).toBe(lastDay);

    const returnTask = checklist.tasks.find((task) => task.assetAssignmentId === assignment.id);
    expect(returnTask?.title).toContain('CHK-LAP-01');
    expect(checklist.settlement?.total).toBeGreaterThan(0);

    await request(app).post('/api/v1/checklists/exit').set(bearer(hrAdmin)).send({ employeeId: leaver.id, lastWorkingDay: lastDay }).expect(409);

    // The settlement estimate is for HR and payroll, not the manager.
    const leaverManager = await prisma.employee.findUniqueOrThrow({ where: { id: leaver.id }, select: { manager: { select: { user: { select: { email: true, role: true } } } } } });
    if (leaverManager.manager?.user?.email && leaverManager.manager.user.role === 'MANAGER') {
      const theirManager = await login({ email: leaverManager.manager.user.email, password: process.env.SEED_DEFAULT_PASSWORD ?? 'ChangeMe@123' });
      const managerView = await request(app).get(`/api/v1/checklists/${checklist.id}`).set(bearer(theirManager)).expect(200);
      expect((managerView.body.data as Checklist).settlement).toBeNull();
    }
    await request(app).get(`/api/v1/checklists/${checklist.id}`).set(bearer(employee)).expect(403);

    await request(app).patch(`/api/v1/checklists/tasks/${returnTask?.id}`).set(bearer(hrAdmin)).send({ status: 'DONE', note: 'Good condition' }).expect(200);
    const returned = await prisma.assetAssignment.findUniqueOrThrow({ where: { id: assignment.id } });
    expect(returned.returnedAt).not.toBeNull();
    expect((await prisma.asset.findUniqueOrThrow({ where: { id: asset.id } })).status).toBe('AVAILABLE');

    // Withdrawn resignation: cancelling puts the employee back to active.
    const cancelled = await request(app).post(`/api/v1/checklists/${checklist.id}/cancel`).set(bearer(hrAdmin)).expect(200);
    expect((cancelled.body.data as Checklist).status).toBe('CANCELLED');
    const restored = await prisma.employee.findUniqueOrThrow({ where: { id: leaver.id }, select: { status: true, exitDate: true } });
    expect(restored).toEqual({ status: 'ACTIVE', exitDate: null });
  });
});
