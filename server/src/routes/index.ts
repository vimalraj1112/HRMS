import { Router } from 'express';
import { announcementsRouter } from '../modules/announcements/announcements.routes';
import { assetsRouter } from '../modules/assets/assets.routes';
import { attendanceRequestsRouter } from '../modules/attendance/attendance-requests.routes';
import { attendanceRouter } from '../modules/attendance/attendance.routes';
import { auditRouter } from '../modules/audit/audit.routes';
import { authRouter } from '../modules/auth/auth.routes';
import { brandingRouter } from '../modules/branding/branding.routes';
import { checklistsRouter } from '../modules/checklists/checklists.routes';
import { companyRegistrationRouter, myCompanyRouter, platformRouter } from '../modules/companies/companies.routes';
import { invitationsRouter, publicInvitationsRouter } from '../modules/invitations/invitations.routes';
import { dashboardRouter } from '../modules/dashboard/dashboard.routes';
import { departmentsRouter } from '../modules/departments/departments.routes';
import { designationsRouter } from '../modules/designations/designations.routes';
import { documentsRouter } from '../modules/documents/documents.routes';
import { emailRouter } from '../modules/email/email.routes';
import { employeesRouter } from '../modules/employees/employees.routes';
import { healthRouter } from '../modules/health/health.routes';
import { holidaysRouter } from '../modules/holidays/holidays.routes';
import { importsRouter } from '../modules/imports/imports.routes';
import { leaveRouter } from '../modules/leave/leave.routes';
import { notificationsRouter } from '../modules/notifications/notifications.routes';
import { payrollRouter } from '../modules/payroll/payroll.routes';
import { performanceRouter } from '../modules/performance/performance.routes';
import { projectsRouter } from '../modules/projects/projects.routes';
import { recruitmentRouter } from '../modules/recruitment/recruitment.routes';
import { reportsRouter } from '../modules/reports/reports.routes';
import { shiftsRouter } from '../modules/shifts/shifts.routes';
import { settingsRouter } from '../modules/settings/settings.routes';
import { timesheetRouter } from '../modules/timesheet/timesheet.routes';
import { usersRouter } from '../modules/users/users.routes';

export const v1Router = Router();

v1Router.use('/health', healthRouter);
v1Router.use('/auth', authRouter);
v1Router.use('/branding', brandingRouter);
// Multi-company: public sign-up and invitation acceptance, each company's own
// profile, and the platform console.
v1Router.use('/companies', companyRegistrationRouter);
v1Router.use('/company', myCompanyRouter);
v1Router.use('/platform', platformRouter);
v1Router.use('/invitations', publicInvitationsRouter, invitationsRouter);
v1Router.use('/users', usersRouter);
v1Router.use('/employees', employeesRouter);
v1Router.use('/departments', departmentsRouter);
v1Router.use('/designations', designationsRouter);
v1Router.use('/attendance-requests', attendanceRequestsRouter);
v1Router.use('/attendance', attendanceRouter);
v1Router.use('/shifts', shiftsRouter);
v1Router.use('/checklists', checklistsRouter);
v1Router.use('/projects', projectsRouter);
v1Router.use('/timesheets', timesheetRouter);
v1Router.use('/notifications', notificationsRouter);
v1Router.use('/email', emailRouter);
v1Router.use('/imports', importsRouter);
v1Router.use('/audit-logs', auditRouter);
v1Router.use('/payroll', payrollRouter);
v1Router.use('/documents', documentsRouter);
v1Router.use('/assets', assetsRouter);
v1Router.use('/recruitment', recruitmentRouter);
v1Router.use('/performance', performanceRouter);
v1Router.use('/announcements', announcementsRouter);
v1Router.use('/dashboard', dashboardRouter);
v1Router.use('/reports', reportsRouter);
v1Router.use('/settings', settingsRouter);

// The leave router owns three top level prefixes. It is mounted behind a prefix
// guard so that an unknown /api/v1 path falls through to the 404 handler
// instead of reaching the leave router's path level authenticate middleware.
const LEAVE_PREFIXES = ['/leaves', '/leave-types', '/leave-balances'];
v1Router.use((req, res, next) => {
  if (LEAVE_PREFIXES.some((prefix) => req.path === prefix || req.path.startsWith(`${prefix}/`))) {
    leaveRouter(req, res, next);
    return;
  }
  next();
});

v1Router.use('/holidays', holidaysRouter);
