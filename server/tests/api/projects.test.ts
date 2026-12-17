import request from 'supertest';
import { beforeAll, describe, expect, it } from 'vitest';
import { db as prisma } from '../helpers/db';
import { ACCOUNTS, app, login, type LoginResult } from '../helpers/testApp';

const bearer = (session: LoginResult) => ({ Authorization: `Bearer ${session.accessToken}` });

interface ProjectBody {
  id: string;
  code: string;
  name: string;
  status: string;
  defaultBillingType: string;
  department: { id: string; name: string };
  manager: { id: string };
  members?: { employee: { id: string } }[];
}

describe('projects', () => {
  let hrAdmin: LoginResult;
  let manager: LoginResult;
  let employee: LoginResult;
  let engineeringId: string;
  let supportId: string;
  let createdId: string;

  beforeAll(async () => {
    [hrAdmin, manager, employee] = await Promise.all([login(ACCOUNTS.hrAdmin), login(ACCOUNTS.manager), login(ACCOUNTS.employee)]);
    engineeringId = (await prisma.department.findFirstOrThrow({ where: { code: 'ENG' } })).id;
    supportId = (await prisma.department.findFirstOrThrow({ where: { code: 'SUP' } })).id;
  });

  it('lets HR create a project with a code under a department', async () => {
    const res = await request(app)
      .post('/api/v1/projects')
      .set(bearer(hrAdmin))
      .send({
        code: 'eng-mobile',
        name: 'Mobile App',
        departmentId: engineeringId,
        managerId: manager.employeeId,
        clientName: 'Contoso',
        defaultBillingType: 'BILLABLE',
        startDate: '2026-01-01',
      })
      .expect(201);

    const project = res.body.data as ProjectBody;
    createdId = project.id;
    expect(project.code).toBe('ENG-MOBILE');
    expect(project.department.id).toBe(engineeringId);
    expect(project.manager.id).toBe(manager.employeeId);
    expect(project.status).toBe('ACTIVE');
  });

  it('rejects a duplicate code, unknown department and dates out of order', async () => {
    const base = { name: 'Dup', departmentId: engineeringId, managerId: manager.employeeId };
    await request(app).post('/api/v1/projects').set(bearer(hrAdmin)).send({ ...base, code: 'ENG-MOBILE' }).expect(409);
    await request(app)
      .post('/api/v1/projects')
      .set(bearer(hrAdmin))
      .send({ ...base, code: 'X-DEPT', departmentId: '00000000-0000-4000-8000-000000000000' })
      .expect(400);
    await request(app)
      .post('/api/v1/projects')
      .set(bearer(hrAdmin))
      .send({ ...base, code: 'X-DATES', startDate: '2026-05-01', endDate: '2026-04-01' })
      .expect(400);
  });

  it('keeps project management to HR', async () => {
    await request(app)
      .post('/api/v1/projects')
      .set(bearer(employee))
      .send({ code: 'NOPE', name: 'Nope', departmentId: engineeringId, managerId: employee.employeeId })
      .expect(403);
    await request(app).get('/api/v1/projects').set(bearer(employee)).expect(403);
    await request(app).get('/api/v1/projects').set(bearer(manager)).expect(200);
  });

  it('lists and filters projects by department and search', async () => {
    const support = await request(app).get(`/api/v1/projects?departmentId=${supportId}`).set(bearer(hrAdmin)).expect(200);
    const codes = (support.body.data as ProjectBody[]).map((project) => project.code);
    expect(codes).toContain('SUP-AMC');
    expect(codes).not.toContain('ENG-PORTAL');

    const search = await request(app).get('/api/v1/projects?search=portal').set(bearer(hrAdmin)).expect(200);
    expect((search.body.data as ProjectBody[]).map((project) => project.code)).toEqual(['ENG-PORTAL']);
  });

  it('assigns employees from any department and removes them again', async () => {
    const hrEmployee = await prisma.employee.findFirstOrThrow({ where: { email: 'pooja@superlink.local' } });

    const added = await request(app)
      .post(`/api/v1/projects/${createdId}/members`)
      .set(bearer(hrAdmin))
      .send({
        members: [
          { employeeId: employee.employeeId, role: 'Developer', allocationPercent: 50 },
          { employeeId: hrEmployee.id, role: 'Coordinator' },
        ],
      })
      .expect(200);
    const memberIds = (added.body.data as ProjectBody).members?.map((member) => member.employee.id);
    expect(memberIds).toEqual(expect.arrayContaining([employee.employeeId, hrEmployee.id]));

    // Upserting the same person updates them instead of adding a duplicate.
    await request(app)
      .post(`/api/v1/projects/${createdId}/members`)
      .set(bearer(hrAdmin))
      .send({ members: [{ employeeId: employee.employeeId, allocationPercent: 80 }] })
      .expect(200);
    expect(await prisma.projectMember.count({ where: { projectId: createdId } })).toBe(2);

    const removed = await request(app)
      .delete(`/api/v1/projects/${createdId}/members`)
      .set(bearer(hrAdmin))
      .send({ employeeIds: [hrEmployee.id] })
      .expect(200);
    expect((removed.body.data as ProjectBody).members?.map((member) => member.employee.id)).toEqual([employee.employeeId]);
  });

  it("shows each person the projects they log time to and the ones they manage", async () => {
    const mine = await request(app).get('/api/v1/projects/mine').set(bearer(employee)).expect(200);
    const memberCodes = (mine.body.data.member as ProjectBody[]).map((project) => project.code);
    // Ananya is in Engineering and also works on a Support project.
    expect(memberCodes).toEqual(expect.arrayContaining(['ENG-PORTAL', 'SUP-AMC', 'ENG-MOBILE']));
    expect(mine.body.data.managed).toEqual([]);

    const managed = await request(app).get('/api/v1/projects/mine').set(bearer(manager)).expect(200);
    expect((managed.body.data.managed as ProjectBody[]).map((project) => project.code)).toEqual(
      expect.arrayContaining(['ENG-PORTAL', 'ENG-INT', 'ENG-MOBILE']),
    );
  });

  it('updates a project and hides inactive ones from time logging', async () => {
    const res = await request(app)
      .patch(`/api/v1/projects/${createdId}`)
      .set(bearer(hrAdmin))
      .send({ status: 'ON_HOLD', defaultBillingType: 'NON_BILLABLE', clientName: null })
      .expect(200);
    expect(res.body.data.status).toBe('ON_HOLD');

    const mine = await request(app).get('/api/v1/projects/mine').set(bearer(employee)).expect(200);
    expect((mine.body.data.member as ProjectBody[]).map((project) => project.code)).not.toContain('ENG-MOBILE');
  });

  it('stops a department with projects from being deleted', async () => {
    const department = await prisma.department.create({ data: { name: 'Project Office', code: 'PMO' } });
    await request(app)
      .post('/api/v1/projects')
      .set(bearer(hrAdmin))
      .send({ code: 'PMO-1', name: 'PMO setup', departmentId: department.id, managerId: manager.employeeId })
      .expect(201);
    await request(app).delete(`/api/v1/departments/${department.id}`).set(bearer(hrAdmin)).expect(409);
  });

  it('deletes a project nobody has logged time to', async () => {
    await request(app).delete(`/api/v1/projects/${createdId}`).set(bearer(hrAdmin)).expect(200);
    await request(app).get(`/api/v1/projects/${createdId}`).set(bearer(hrAdmin)).expect(404);
  });
});
