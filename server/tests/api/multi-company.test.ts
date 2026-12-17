import { readFileSync } from 'node:fs';
import path from 'node:path';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { prisma } from '../../src/config/prisma';
import { runAsSystem } from '../../src/config/tenancy';
import { leaveRouter } from '../../src/modules/leave/leave.routes';
import { v1Router } from '../../src/routes';
import { hashPassword } from '../../src/utils/password';
import { db as superlinkDb, dbFor, demoCompanyId } from '../helpers/db';
import { ACCOUNTS, app, login, type Credentials, type LoginResult } from '../helpers/testApp';

/**
 * Two companies on one platform: the seeded SuperLink company and a second
 * company registered through the API. Each must only ever see its own data.
 */

const PASSWORD = 'Secret@1234';
const PLATFORM: Credentials = { email: 'platform.admin@hrms.test', password: PASSWORD };
const UD_ADMIN: Credentials = { email: 'udhith@udhith.test', password: PASSWORD };
const UD_COMPANY_NAME = "Udhith's Company";

const bearer = (session: LoginResult) => ({ Authorization: `Bearer ${session.accessToken}` });

let platform: LoginResult;
let slAdmin: LoginResult;
let slEmployee: LoginResult;
let udAdmin: LoginResult;
let udEmployee: LoginResult;
let slCompanyId: string;
let udCompanyId: string;
let udEmployeeRecordId: string;
let udDepartmentId: string;

/* ───────────────────────────── Route discovery ───────────────────────────── */

interface Layer {
  route?: { path: string; methods: Record<string, boolean> };
  handle: { stack?: Layer[] };
  matchers?: Array<(path: string) => unknown>;
}

/**
 * Every API route with an :id parameter, with its full path. Mount prefixes
 * are read from routes/index.ts and matched against each router layer, and the
 * test fails if a router cannot be matched, so a new module is never skipped.
 */
function idRoutes(): { method: string; path: string }[] {
  const source = readFileSync(path.resolve(__dirname, '../../src/routes/index.ts'), 'utf8');
  const prefixes = [...source.matchAll(/v1Router\.use\('([^']+)'/g)].map((match) => match[1] as string);
  const routes: { method: string; path: string }[] = [];

  const collect = (stack: Layer[], prefix: string) => {
    for (const layer of stack) {
      if (layer.route) {
        for (const method of Object.keys(layer.route.methods)) routes.push({ method, path: `${prefix}${layer.route.path}` });
      }
    }
  };

  for (const layer of (v1Router as unknown as { stack: Layer[] }).stack) {
    if (!layer.handle.stack) continue;
    const prefix = prefixes.find((candidate) => layer.matchers?.some((match) => match(candidate)));
    if (!prefix) throw new Error('A router mounted in routes/index.ts could not be matched to its prefix');
    collect(layer.handle.stack, prefix);
  }
  // The leave router is mounted behind a prefix guard and carries full paths.
  collect((leaveRouter as unknown as { stack: Layer[] }).stack, '');

  return routes.filter((route) => route.path.includes('/:id'));
}

/* ───────────────────────────── Setup ───────────────────────────── */

beforeAll(async () => {
  slCompanyId = await demoCompanyId();
  await runAsSystem(async () =>
    prisma.user.create({
      data: { email: PLATFORM.email, passwordHash: await hashPassword(PASSWORD), role: 'EMPLOYEE', isPlatformAdmin: true },
    }),
  );
  platform = await login(PLATFORM);
  slAdmin = await login(ACCOUNTS.superAdmin);
  slEmployee = await login(ACCOUNTS.employee);
});

afterAll(async () => {
  // Leave the second company in place but signed out; other files only use SuperLink.
  await runAsSystem(() => prisma.user.deleteMany({ where: { email: PLATFORM.email } }));
});

describe('multi-company platform', () => {
  it('registers a company that cannot sign in until a platform admin approves it', async () => {
    const registered = await request(app)
      .post('/api/v1/companies/register')
      .field('companyName', UD_COMPANY_NAME)
      .field('companyEmail', 'hello@udhith.test')
      .field('phone', '+91 98765 43210')
      .field('address', '12 Anna Salai, Chennai')
      .field('adminFirstName', 'Udhith')
      .field('adminLastName', 'Kumar')
      .field('adminEmail', UD_ADMIN.email)
      .field('password', PASSWORD)
      .attach('logo', Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex'), { filename: 'logo.png', contentType: 'image/png' })
      .expect(201);

    // No platform email sender in tests, so the company goes straight to approval.
    expect(registered.body.data.status).toBe('PENDING_APPROVAL');
    udCompanyId = registered.body.data.companyId as string;
    expect(udCompanyId).not.toBe(slCompanyId);

    const blocked = await request(app).post('/api/v1/auth/login').send(UD_ADMIN).expect(403);
    expect(blocked.body.message).toMatch(/waiting for approval/i);

    // The same administrator email cannot register a second company.
    await request(app)
      .post('/api/v1/companies/register')
      .field('companyName', 'Another Co')
      .field('companyEmail', 'x@another.test')
      .field('adminFirstName', 'A')
      .field('adminLastName', 'B')
      .field('adminEmail', UD_ADMIN.email)
      .field('password', PASSWORD)
      .expect(409);
  });

  it('rejects a logo that is not really an image', async () => {
    await request(app)
      .post('/api/v1/companies/register')
      .field('companyName', 'Bad Logo Co')
      .field('companyEmail', 'bad@logo.test')
      .field('adminFirstName', 'A')
      .field('adminLastName', 'B')
      .field('adminEmail', 'admin@badlogo.test')
      .field('password', PASSWORD)
      .attach('logo', Buffer.from('<svg onload="alert(1)"></svg>'), { filename: 'logo.png', contentType: 'image/png' })
      .expect(400);
  });

  it('keeps the platform console for platform admins only', async () => {
    await request(app).get('/api/v1/platform/companies').set(bearer(slAdmin)).expect(403);
    await request(app).get('/api/v1/platform/stats').set(bearer(slEmployee)).expect(403);

    const pending = await request(app).get('/api/v1/platform/companies?status=PENDING_APPROVAL').set(bearer(platform)).expect(200);
    expect((pending.body.data as { id: string }[]).map((company) => company.id)).toContain(udCompanyId);

    const approved = await request(app)
      .patch(`/api/v1/platform/companies/${udCompanyId}/status`)
      .set(bearer(platform))
      .send({ status: 'ACTIVE' })
      .expect(200);
    expect(approved.body.data.status).toBe('ACTIVE');
    expect(approved.body.data.admin.email).toBe(UD_ADMIN.email);

    const stats = await request(app).get('/api/v1/platform/stats').set(bearer(platform)).expect(200);
    expect(stats.body.data.companies.active).toBeGreaterThanOrEqual(2);
  });

  it('never lets the platform admin open company HR data', async () => {
    await request(app).get('/api/v1/employees').set(bearer(platform)).expect(403);
    await request(app).get('/api/v1/payroll/runs').set(bearer(platform)).expect(403);
    const me = await request(app).get('/api/v1/auth/me').set(bearer(platform)).expect(200);
    expect(me.body.data).toMatchObject({ isPlatformAdmin: true, company: null, employee: null });
  });

  it('signs the new admin into their own workspace with its name and logo', async () => {
    const response = await request(app).post('/api/v1/auth/login').send(UD_ADMIN).expect(200);
    expect(response.body.data.user.company).toMatchObject({ id: udCompanyId, name: UD_COMPANY_NAME });
    expect(response.body.data.user.company.logoUrl).toMatch(new RegExp(`^/branding/companies/${udCompanyId}/logo`));
    udAdmin = await login(UD_ADMIN);

    const logo = await request(app).get(`/api/v1${response.body.data.user.company.logoUrl as string}`).expect(200);
    expect(logo.headers['content-type']).toBe('image/png');

    // Existing SuperLink accounts keep signing in to SuperLink.
    const sl = await request(app).post('/api/v1/auth/login').send(ACCOUNTS.superAdmin).expect(200);
    expect(sl.body.data.user.company.id).toBe(slCompanyId);
  });

  it('gives the new company its own starter set and numbering', async () => {
    const shifts = await request(app).get('/api/v1/shifts').set(bearer(udAdmin)).expect(200);
    expect((shifts.body.data as { code: string }[]).map((shift) => shift.code)).toEqual(['GEN']);

    const templates = await request(app).get('/api/v1/checklists/templates').set(bearer(udAdmin)).expect(200);
    expect(templates.body.data).toHaveLength(2);

    const company = await request(app).get('/api/v1/company').set(bearer(udAdmin)).expect(200);
    expect(company.body.data).toMatchObject({ name: UD_COMPANY_NAME, employeeCodePrefix: 'UC' });
  });

  it('lets both companies add employees independently, even with clashing codes and names', async () => {
    // Same department name and code as SuperLink: allowed, because each company has its own.
    const department = await request(app)
      .post('/api/v1/departments')
      .set(bearer(udAdmin))
      .send({ name: 'Engineering', code: 'ENG' })
      .expect(201);
    udDepartmentId = department.body.data.id as string;

    const created = await request(app)
      .post('/api/v1/employees')
      .set(bearer(udAdmin))
      .send({ firstName: 'Priya', lastName: 'S', email: 'priya@udhith.test', joiningDate: '2024-01-01', departmentId: udDepartmentId })
      .expect(201);
    udEmployeeRecordId = created.body.data.id as string;
    expect(created.body.data.employeeCode).toBe('UC0002');

    const udList = await request(app).get('/api/v1/employees?limit=100').set(bearer(udAdmin)).expect(200);
    const udEmails = (udList.body.data as { email: string }[]).map((employee) => employee.email).sort();
    expect(udEmails).toEqual(['priya@udhith.test', UD_ADMIN.email].sort());

    const slList = await request(app).get('/api/v1/employees?limit=100').set(bearer(slAdmin)).expect(200);
    const slEmails: string[] = (slList.body.data as { email: string }[]).map((employee) => employee.email);
    expect(slEmails).not.toContain('priya@udhith.test');
    expect(slEmails).not.toContain(UD_ADMIN.email);
    expect(slList.body.meta.total).toBe(await superlinkDb.employee.count());
  });

  it("refuses links to another company's records, whatever the request says", async () => {
    const slDepartment = await superlinkDb.department.findFirstOrThrow({ select: { id: true } });
    const slManager = await superlinkDb.employee.findFirstOrThrow({ select: { id: true } });

    await request(app)
      .patch(`/api/v1/employees/${udEmployeeRecordId}`)
      .set(bearer(udAdmin))
      .send({ departmentId: slDepartment.id })
      .expect((response) => expect([404, 422]).toContain(response.status));
    await request(app)
      .patch(`/api/v1/employees/${udEmployeeRecordId}`)
      .set(bearer(udAdmin))
      .send({ managerId: slManager.id })
      .expect((response) => expect([404, 422]).toContain(response.status));

    // A companyId sent by the client is ignored: the record lands in the caller's company.
    const sneaky = await request(app)
      .post('/api/v1/departments')
      .set(bearer(udAdmin))
      .send({ name: 'Finance', code: 'FIN9', companyId: slCompanyId })
      .expect((response) => expect([201, 400]).toContain(response.status));
    if (sneaky.status === 201) {
      const stored = await runAsSystem(() => prisma.department.findUniqueOrThrow({ where: { id: sneaky.body.data.id as string } }));
      expect(stored.companyId).toBe(udCompanyId);
    }

    // The database itself refuses a cross-company link even if application code tried.
    await expect(dbFor(udCompanyId).employee.update({ where: { id: udEmployeeRecordId }, data: { departmentId: slDepartment.id } })).rejects.toThrow(
      /cross_company_reference|not found|No record/i,
    );
  });

  it('activates an invited employee only in the inviting company', async () => {
    const invited = await request(app)
      .post('/api/v1/invitations')
      .set(bearer(udAdmin))
      .send({ email: 'ravi@udhith.test', firstName: 'Ravi', lastName: 'M' })
      .expect(201);
    expect(invited.body.data.emailSent).toBe(false);
    const token = new URL(invited.body.data.inviteUrl as string).searchParams.get('token') ?? '';

    // SuperLink cannot see or revoke Udhith's invitations.
    const slInvites = await request(app).get('/api/v1/invitations').set(bearer(slAdmin)).expect(200);
    expect(slInvites.body.data).toHaveLength(0);
    await request(app).delete(`/api/v1/invitations/${invited.body.data.invitation.id as string}`).set(bearer(slAdmin)).expect(404);

    // Only an account manager may invite someone with more than employee access.
    const hrAdmin = await login(ACCOUNTS.hrAdmin);
    await request(app).post('/api/v1/invitations').set(bearer(hrAdmin)).send({ email: 'boss@x.test', firstName: 'B', lastName: 'X', role: 'SUPER_ADMIN' }).expect(403);

    const preview = await request(app).get(`/api/v1/invitations/preview?token=${token}`).expect(200);
    expect(preview.body.data).toMatchObject({ companyName: UD_COMPANY_NAME, email: 'ravi@udhith.test' });

    await request(app).post('/api/v1/invitations/accept').send({ token, password: 'weak' }).expect(400);
    await request(app).post('/api/v1/invitations/accept').send({ token, password: PASSWORD }).expect(200);
    await request(app).post('/api/v1/invitations/accept').send({ token, password: PASSWORD }).expect(422);

    udEmployee = await login({ email: 'ravi@udhith.test', password: PASSWORD });
    const me = await request(app).get('/api/v1/auth/me').set(bearer(udEmployee)).expect(200);
    expect(me.body.data.company.id).toBe(udCompanyId);
    expect(me.body.data.role).toBe('EMPLOYEE');
  });

  it('keeps attendance separate', async () => {
    await request(app).post('/api/v1/attendance/clock-in').set(bearer(udEmployee)).send({ workFrom: 'Office' }).expect(201);

    const udAttendance = await request(app).get('/api/v1/attendance?limit=100').set(bearer(udAdmin)).expect(200);
    expect(udAttendance.body.data.length).toBe(1);

    const slAttendance = await request(app).get('/api/v1/attendance?limit=100').set(bearer(slAdmin)).expect(200);
    const slEmployeeIds = new Set((await superlinkDb.employee.findMany({ select: { id: true } })).map((row) => row.id));
    for (const row of slAttendance.body.data as Array<{ employee?: { id: string }; employeeId?: string }>) {
      expect(slEmployeeIds.has(row.employee?.id ?? row.employeeId ?? '')).toBe(true);
    }
  });

  it('keeps leave types and leave requests separate', async () => {
    const udTypes = await request(app).get('/api/v1/leave-types').set(bearer(udAdmin)).expect(200);
    expect((udTypes.body.data as { code: string }[]).map((type) => type.code)).toEqual(['COMP']);

    // Same code as a SuperLink leave type: fine, each company has its own list.
    const slCodes = (await superlinkDb.leaveType.findMany({ select: { code: true } })).map((row) => row.code);
    const sharedCode = slCodes.find((code) => code !== 'COMP') ?? 'CL';
    await request(app)
      .post('/api/v1/leave-types')
      .set(bearer(udAdmin))
      .send({ name: 'Casual leave', code: sharedCode, annualQuota: 12 })
      .expect(201);

    const udLeaves = await request(app).get('/api/v1/leaves?limit=100').set(bearer(udAdmin)).expect(200);
    expect(udLeaves.body.data).toHaveLength(0);
    const slLeaves = await request(app).get('/api/v1/leaves?limit=100').set(bearer(slAdmin)).expect(200);
    expect(slLeaves.body.meta.total).toBe(await superlinkDb.leaveRequest.count());
  });

  it('keeps payroll separate, including runs for the same month', async () => {
    const slRun = await superlinkDb.payrollRun.findFirst({ select: { month: true, year: true } });
    const period = slRun ?? { month: 1, year: 2026 };

    await request(app)
      .post('/api/v1/payroll/salary-structures')
      .set(bearer(udAdmin))
      .send({ employeeId: udEmployeeRecordId, effectiveFrom: '2024-01-01', basicSalary: 40000, hra: 10000 })
      .expect(201);

    // A SuperLink payroll officer cannot give Udhith's employee a salary.
    const finance = await login(ACCOUNTS.finance);
    await request(app)
      .post('/api/v1/payroll/salary-structures')
      .set(bearer(finance))
      .send({ employeeId: udEmployeeRecordId, effectiveFrom: `${period.year - 1}-01-01`, basicSalary: 1 })
      .expect((response) => expect([404, 422]).toContain(response.status));

    await request(app).post('/api/v1/payroll/runs/process').set(bearer(udAdmin)).send(period).expect((response) => expect([200, 201]).toContain(response.status));

    const udRuns = await request(app).get('/api/v1/payroll/runs').set(bearer(udAdmin)).expect(200);
    expect(udRuns.body.data).toHaveLength(1);
    const slRuns = await request(app).get('/api/v1/payroll/runs').set(bearer(finance)).expect(200);
    expect((slRuns.body.data as { id: string }[]).map((run) => run.id)).not.toContain(udRuns.body.data[0].id);

    const udPayslips = await request(app).get('/api/v1/payroll/payslips?limit=100').set(bearer(udAdmin)).expect(200);
    for (const slip of udPayslips.body.data as Array<{ employee?: { id: string }; employeeId?: string }>) {
      expect(slip.employee?.id ?? slip.employeeId).not.toBeUndefined();
    }
    const slPayslipTotal = (await request(app).get('/api/v1/payroll/payslips?limit=1').set(bearer(finance)).expect(200)).body.meta.total;
    expect(slPayslipTotal).toBe(await superlinkDb.payslip.count());
  });

  it("returns nothing for another company's ids on every :id route", async () => {
    // One id of each kind of SuperLink record.
    const samples = await Promise.all([
      superlinkDb.employee.findFirst({ select: { id: true } }),
      superlinkDb.department.findFirst({ select: { id: true } }),
      superlinkDb.designation.findFirst({ select: { id: true } }),
      superlinkDb.user.findFirst({ select: { id: true } }),
      superlinkDb.leaveType.findFirst({ select: { id: true } }),
      superlinkDb.leaveRequest.findFirst({ select: { id: true } }),
      superlinkDb.leaveBalance.findFirst({ select: { id: true } }),
      superlinkDb.holiday.findFirst({ select: { id: true } }),
      superlinkDb.attendance.findFirst({ select: { id: true } }),
      superlinkDb.attendanceRequest.findFirst({ select: { id: true } }),
      superlinkDb.shift.findFirst({ select: { id: true } }),
      superlinkDb.employeeDocument.findFirst({ select: { id: true } }),
      superlinkDb.salaryStructure.findFirst({ select: { id: true } }),
      superlinkDb.payrollRun.findFirst({ select: { id: true } }),
      superlinkDb.payslip.findFirst({ select: { id: true } }),
      superlinkDb.asset.findFirst({ select: { id: true } }),
      superlinkDb.jobOpening.findFirst({ select: { id: true } }),
      superlinkDb.candidate.findFirst({ select: { id: true } }),
      superlinkDb.interview.findFirst({ select: { id: true } }),
      superlinkDb.offer.findFirst({ select: { id: true } }),
      superlinkDb.goal.findFirst({ select: { id: true } }),
      superlinkDb.performanceReview.findFirst({ select: { id: true } }),
      superlinkDb.announcement.findFirst({ select: { id: true } }),
      superlinkDb.notification.findFirst({ select: { id: true } }),
      superlinkDb.employeeChecklist.findFirst({ select: { id: true } }),
      superlinkDb.checklistTask.findFirst({ select: { id: true } }),
      superlinkDb.checklistTemplate.findFirst({ select: { id: true } }),
      superlinkDb.auditLog.findFirst({ select: { id: true } }),
      superlinkDb.project.findFirst({ select: { id: true } }),
    ]);
    const ids = samples.flatMap((row) => (row ? [row.id] : []));
    expect(ids.length).toBeGreaterThan(10);

    const before = await Promise.all([superlinkDb.employee.count(), superlinkDb.department.count(), superlinkDb.leaveRequest.count(), superlinkDb.payslip.count()]);

    const routes = idRoutes();
    expect(routes.length).toBeGreaterThan(40);

    const leaks: string[] = [];
    for (const route of routes) {
      for (const id of ids) {
        const url = `/api/v1${route.path.replace(/:id\b/g, id).replace(/:[a-zA-Z]+/g, id)}`;
        const call = request(app)[route.method as 'get' | 'post' | 'put' | 'patch' | 'delete'](url).set(bearer(udAdmin));
        const response = route.method === 'get' || route.method === 'delete' ? await call : await call.send({});
        if (response.status >= 200 && response.status < 300) leaks.push(`${route.method.toUpperCase()} ${route.path} (${id}) -> ${response.status}`);
      }
    }
    expect(leaks).toEqual([]);

    // And nothing of SuperLink's was changed or removed along the way.
    const after = await Promise.all([superlinkDb.employee.count(), superlinkDb.department.count(), superlinkDb.leaveRequest.count(), superlinkDb.payslip.count()]);
    expect(after).toEqual(before);
  }, 300_000); // ~2,000 requests: one per route and record kind

  it("does not let a SuperLink employee read Udhith's records, or the reverse", async () => {
    await request(app).get(`/api/v1/employees/${udEmployeeRecordId}`).set(bearer(slEmployee)).expect((r) => expect([403, 404]).toContain(r.status));
    await request(app).get(`/api/v1/employees/${udEmployeeRecordId}`).set(bearer(slAdmin)).expect(404);

    const slRecord = slEmployee.employeeId ?? '';
    await request(app).get(`/api/v1/employees/${slRecord}`).set(bearer(udEmployee)).expect((r) => expect([403, 404]).toContain(r.status));
    await request(app).get(`/api/v1/employees/${slRecord}`).set(bearer(udAdmin)).expect(404);
  });

  it('signs a suspended company out at once, and lets it back in when reactivated', async () => {
    await request(app).patch(`/api/v1/platform/companies/${udCompanyId}/status`).set(bearer(platform)).send({ status: 'SUSPENDED', reason: 'Unpaid invoice' }).expect(200);

    await request(app).get('/api/v1/employees').set(bearer(udAdmin)).expect((r) => expect([401, 403]).toContain(r.status));
    const blocked = await request(app).post('/api/v1/auth/login').send(UD_ADMIN).expect(403);
    expect(blocked.body.message).toMatch(/suspended/i);

    // SuperLink is unaffected.
    await request(app).get('/api/v1/employees').set(bearer(slAdmin)).expect(200);

    await request(app).patch(`/api/v1/platform/companies/${udCompanyId}/status`).set(bearer(platform)).send({ status: 'ACTIVE' }).expect(200);
    udAdmin = await login(UD_ADMIN);
    await request(app).get('/api/v1/employees').set(bearer(udAdmin)).expect(200);
  });
});
