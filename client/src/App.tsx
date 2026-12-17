import { useEffect, type ReactNode } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { AppShell } from '@/components/layout/AppShell';
import { PlatformShell } from '@/components/layout/PlatformShell';
import { ProtectedRoute } from '@/components/routing/ProtectedRoute';
import { useAuthStore } from '@/stores/auth.store';
import { ChangePasswordPage } from '@/pages/auth/ChangePasswordPage';
import { LoginPage } from '@/pages/auth/LoginPage';
import { ForgotPasswordPage, ResetPasswordPage } from '@/pages/auth/PasswordResetPages';
import { AcceptInvitePage, RegisterCompanyPage, VerifyCompanyEmailPage } from '@/pages/auth/CompanyOnboardingPages';
import { CompanyProfilePage } from '@/pages/company/CompanyProfilePage';
import { InvitationsPage } from '@/pages/company/InvitationsPage';
import { PlatformCompaniesPage, PlatformEmailPage, PlatformOverviewPage } from '@/pages/platform/PlatformPages';
import { COMPANY_ADMINS, INVITERS } from '@/config/navigation';
import { AuditLogsPage } from '@/pages/audit/AuditLogsPage';
import { PayrollRunsPage } from '@/pages/payroll/PayrollRunsPage';
import { PayslipPrintPage } from '@/pages/payroll/PayslipPrintPage';
import { PayslipsPage } from '@/pages/payroll/PayslipsPage';
import { SalaryStructuresPage } from '@/pages/payroll/SalaryStructuresPage';
import { AttendancePage, MyAttendancePage, TeamAttendancePage } from '@/pages/attendance/AttendancePages';
import { AnnouncementsPage } from '@/pages/announcements/AnnouncementsPage';
import { DashboardPage } from '@/pages/dashboard/DashboardPage';
import { DepartmentsPage } from '@/pages/departments/DepartmentsPage';
import { DesignationsPage } from '@/pages/designations/DesignationsPage';
import { DocumentsPage } from '@/pages/documents/DocumentsPage';
import { EmployeeCreatePage } from '@/pages/employees/EmployeeCreatePage';
import { EmployeeDetailPage } from '@/pages/employees/EmployeeDetailPage';
import { EmployeesPage } from '@/pages/employees/EmployeesPage';
import { MyProfilePage } from '@/pages/employees/MyProfilePage';
import { ForbiddenPage } from '@/pages/ForbiddenPage';
import { HelpCenterPage } from '@/pages/help/HelpCenterPage';
import { HolidaysPage } from '@/pages/holidays/HolidaysPage';
import { InventoryPage } from '@/pages/inventory/InventoryPage';
import { MyAssetsPage } from '@/pages/inventory/MyAssetsPage';
import { LeaveBalancesPage } from '@/pages/leave/LeaveBalancesPage';
import { LeaveRequestsPage } from '@/pages/leave/LeaveRequestsPage';
import { LeaveTypesPage } from '@/pages/leave/LeaveTypesPage';
import { MyLeavesPage } from '@/pages/leave/MyLeavesPage';
import { NotFoundPage } from '@/pages/NotFoundPage';
import { PlaceholderPage } from '@/pages/PlaceholderPage';
import { GoalsPage } from '@/pages/performance/GoalsPage';
import { ReviewsPage } from '@/pages/performance/ReviewsPage';
import { CandidatesPage } from '@/pages/recruitment/CandidatesPage';
import { InterviewsPage } from '@/pages/recruitment/InterviewsPage';
import { JobsPage } from '@/pages/recruitment/JobsPage';
import { OffersPage } from '@/pages/recruitment/OffersPage';
import { ReportsPage } from '@/pages/reports/ReportsPage';
import { SettingsPage } from '@/pages/settings/SettingsPage';
import { ProjectTimesheetPage } from '@/pages/timesheets/ProjectTimesheetPage';
import { TimesheetsPage } from '@/pages/timesheets/TimesheetsPage';
import { ProjectsPage } from '@/pages/projects/ProjectsPage';
import { ShiftsPage } from '@/pages/shifts/ShiftsPage';
import { ImportPage } from '@/pages/imports/ImportPage';
import { ChecklistsPage } from '@/pages/checklists/ChecklistsPage';
import { OrgChartPage } from '@/pages/employees/OrgChartPage';
import { ChecklistDetailPage } from '@/pages/checklists/ChecklistDetailPage';
import { CorrectionsPage } from '@/pages/attendance/CorrectionsPage';
import { UsersPage } from '@/pages/users/UsersPage';
import type { Role } from '@/types/api';

const PEOPLE_ROLES: Role[] = ['SUPER_ADMIN', 'HR_ADMIN', 'HR_MANAGER', 'MANAGER'];
const HR_ROLES: Role[] = ['SUPER_ADMIN', 'HR_ADMIN', 'HR_MANAGER'];
const RECRUITMENT_ROLES: Role[] = ['SUPER_ADMIN', 'HR_ADMIN', 'HR_MANAGER', 'RECRUITER'];

function Shell({ children }: { children: ReactNode }) {
  return <AppShell>{children}</AppShell>;
}

export default function App() {
  const hydrate = useAuthStore((state) => state.hydrate);

  useEffect(() => {
    hydrate();
  }, [hydrate]);

  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route path="/forgot-password" element={<ForgotPasswordPage />} />
      <Route path="/reset-password" element={<ResetPasswordPage />} />
      <Route path="/register" element={<RegisterCompanyPage />} />
      <Route path="/register/verify" element={<VerifyCompanyEmailPage />} />
      <Route path="/accept-invite" element={<AcceptInvitePage />} />

      {/* Platform console: platform administrators only. */}
      <Route
        path="/platform"
        element={
          <ProtectedRoute platform>
            <PlatformShell>
              <PlatformOverviewPage />
            </PlatformShell>
          </ProtectedRoute>
        }
      />
      <Route
        path="/platform/companies"
        element={
          <ProtectedRoute platform>
            <PlatformShell>
              <PlatformCompaniesPage />
            </PlatformShell>
          </ProtectedRoute>
        }
      />
      <Route
        path="/platform/email"
        element={
          <ProtectedRoute platform>
            <PlatformShell>
              <PlatformEmailPage />
            </PlatformShell>
          </ProtectedRoute>
        }
      />

      <Route
        path="/change-password"
        element={
          <ProtectedRoute>
            <ChangePasswordPage />
          </ProtectedRoute>
        }
      />

      <Route
        path="/dashboard"
        element={
          <ProtectedRoute>
            <Shell>
              <DashboardPage />
            </Shell>
          </ProtectedRoute>
        }
      />

      <Route
        path="/profile"
        element={
          <ProtectedRoute>
            <Shell>
              <MyProfilePage />
            </Shell>
          </ProtectedRoute>
        }
      />

      <Route
        path="/employees"
        element={
          <ProtectedRoute roles={PEOPLE_ROLES}>
            <Shell>
              <EmployeesPage />
            </Shell>
          </ProtectedRoute>
        }
      />

      <Route
        path="/employees/new"
        element={
          <ProtectedRoute roles={['SUPER_ADMIN', 'HR_ADMIN', 'RECRUITER']}>
            <Shell>
              <EmployeeCreatePage />
            </Shell>
          </ProtectedRoute>
        }
      />

      <Route
        path="/employees/:id"
        element={
          <ProtectedRoute>
            <Shell>
              <EmployeeDetailPage />
            </Shell>
          </ProtectedRoute>
        }
      />

      <Route
        path="/departments"
        element={
          <ProtectedRoute roles={HR_ROLES}>
            <Shell>
              <DepartmentsPage />
            </Shell>
          </ProtectedRoute>
        }
      />

      <Route
        path="/designations"
        element={
          <ProtectedRoute roles={HR_ROLES}>
            <Shell>
              <DesignationsPage />
            </Shell>
          </ProtectedRoute>
        }
      />

      <Route
        path="/attendance"
        element={
          <ProtectedRoute roles={HR_ROLES}>
            <Shell>
              <AttendancePage />
            </Shell>
          </ProtectedRoute>
        }
      />

      <Route
        path="/attendance/team"
        element={
          <ProtectedRoute roles={PEOPLE_ROLES}>
            <Shell>
              <TeamAttendancePage />
            </Shell>
          </ProtectedRoute>
        }
      />

      <Route
        path="/attendance/my"
        element={
          <ProtectedRoute>
            <Shell>
              <MyAttendancePage />
            </Shell>
          </ProtectedRoute>
        }
      />

      <Route
        path="/timesheets/my"
        element={
          <ProtectedRoute>
            <Shell>
              <TimesheetsPage mode="my" />
            </Shell>
          </ProtectedRoute>
        }
      />

      <Route
        path="/timesheets/projects"
        element={
          <ProtectedRoute>
            <Shell>
              <ProjectTimesheetPage />
            </Shell>
          </ProtectedRoute>
        }
      />

      <Route
        path="/projects"
        element={
          <ProtectedRoute roles={['SUPER_ADMIN', 'HR_ADMIN', 'HR_MANAGER', 'MANAGER', 'FINANCE']}>
            <Shell>
              <ProjectsPage />
            </Shell>
          </ProtectedRoute>
        }
      />

      <Route
        path="/timesheets"
        element={
          <ProtectedRoute roles={['SUPER_ADMIN', 'HR_ADMIN', 'HR_MANAGER', 'MANAGER', 'FINANCE']}>
            <Shell>
              <TimesheetsPage mode="all" />
            </Shell>
          </ProtectedRoute>
        }
      />

      <Route
        path="/attendance/requests"
        element={
          <ProtectedRoute roles={['SUPER_ADMIN', 'HR_ADMIN', 'HR_MANAGER', 'MANAGER']}>
            <Shell>
              <CorrectionsPage />
            </Shell>
          </ProtectedRoute>
        }
      />

      <Route
        path="/org-chart"
        element={
          <ProtectedRoute roles={['SUPER_ADMIN', 'HR_ADMIN', 'HR_MANAGER', 'MANAGER']}>
            <Shell>
              <OrgChartPage />
            </Shell>
          </ProtectedRoute>
        }
      />

      <Route
        path="/checklists"
        element={
          <ProtectedRoute roles={['SUPER_ADMIN', 'HR_ADMIN', 'HR_MANAGER', 'MANAGER', 'FINANCE']}>
            <Shell>
              <ChecklistsPage />
            </Shell>
          </ProtectedRoute>
        }
      />

      <Route
        path="/checklists/:id"
        element={
          <ProtectedRoute roles={['SUPER_ADMIN', 'HR_ADMIN', 'HR_MANAGER', 'MANAGER', 'FINANCE']}>
            <Shell>
              <ChecklistDetailPage />
            </Shell>
          </ProtectedRoute>
        }
      />

      <Route
        path="/imports"
        element={
          <ProtectedRoute roles={['SUPER_ADMIN', 'HR_ADMIN', 'FINANCE', 'RECRUITER']}>
            <Shell>
              <ImportPage />
            </Shell>
          </ProtectedRoute>
        }
      />

      <Route
        path="/shifts"
        element={
          <ProtectedRoute roles={['SUPER_ADMIN', 'HR_ADMIN', 'HR_MANAGER', 'MANAGER']}>
            <Shell>
              <ShiftsPage />
            </Shell>
          </ProtectedRoute>
        }
      />

      <Route
        path="/leaves/my"
        element={
          <ProtectedRoute>
            <Shell>
              <MyLeavesPage />
            </Shell>
          </ProtectedRoute>
        }
      />

      <Route
        path="/leaves/requests"
        element={
          <ProtectedRoute roles={PEOPLE_ROLES}>
            <Shell>
              <LeaveRequestsPage />
            </Shell>
          </ProtectedRoute>
        }
      />

      <Route
        path="/leaves/types"
        element={
          <ProtectedRoute roles={HR_ROLES}>
            <Shell>
              <LeaveTypesPage />
            </Shell>
          </ProtectedRoute>
        }
      />

      <Route
        path="/leaves/balances"
        element={
          <ProtectedRoute roles={HR_ROLES}>
            <Shell>
              <LeaveBalancesPage />
            </Shell>
          </ProtectedRoute>
        }
      />

      <Route
        path="/holidays"
        element={
          <ProtectedRoute>
            <Shell>
              <HolidaysPage />
            </Shell>
          </ProtectedRoute>
        }
      />

      <Route
        path="/audit-logs"
        element={
          <ProtectedRoute roles={['SUPER_ADMIN']}>
            <Shell>
              <AuditLogsPage />
            </Shell>
          </ProtectedRoute>
        }
      />

      <Route
        path="/payroll/payslips"
        element={
          <ProtectedRoute>
            <Shell>
              <PayslipsPage />
            </Shell>
          </ProtectedRoute>
        }
      />

      <Route
        path="/payroll/payslips/print-sheet"
        element={
          <ProtectedRoute>
            <PayslipPrintPage />
          </ProtectedRoute>
        }
      />

      <Route
        path="/payroll/payslips/:id/print"
        element={
          <ProtectedRoute>
            <PayslipPrintPage />
          </ProtectedRoute>
        }
      />

      <Route
        path="/payroll/salary"
        element={
          <ProtectedRoute roles={['SUPER_ADMIN', 'FINANCE', 'HR_ADMIN']}>
            <Shell>
              <SalaryStructuresPage />
            </Shell>
          </ProtectedRoute>
        }
      />

      <Route
        path="/payroll"
        element={
          <ProtectedRoute roles={['SUPER_ADMIN', 'FINANCE']}>
            <Shell>
              <PayrollRunsPage />
            </Shell>
          </ProtectedRoute>
        }
      />

      <Route
        path="/documents"
        element={
          <ProtectedRoute>
            <Shell>
              <DocumentsPage />
            </Shell>
          </ProtectedRoute>
        }
      />

      <Route
        path="/inventory"
        element={
          <ProtectedRoute roles={['SUPER_ADMIN', 'HR_ADMIN', 'HR_MANAGER', 'FINANCE']}>
            <Shell>
              <InventoryPage />
            </Shell>
          </ProtectedRoute>
        }
      />

      <Route
        path="/inventory/my"
        element={
          <ProtectedRoute>
            <Shell>
              <MyAssetsPage />
            </Shell>
          </ProtectedRoute>
        }
      />

      <Route
        path="/recruitment/jobs"
        element={
          <ProtectedRoute roles={RECRUITMENT_ROLES}>
            <Shell>
              <JobsPage />
            </Shell>
          </ProtectedRoute>
        }
      />

      <Route
        path="/recruitment/candidates"
        element={
          <ProtectedRoute roles={RECRUITMENT_ROLES}>
            <Shell>
              <CandidatesPage />
            </Shell>
          </ProtectedRoute>
        }
      />

      <Route
        path="/recruitment/interviews"
        element={
          <ProtectedRoute roles={RECRUITMENT_ROLES}>
            <Shell>
              <InterviewsPage />
            </Shell>
          </ProtectedRoute>
        }
      />

      <Route
        path="/recruitment/offers"
        element={
          <ProtectedRoute roles={['SUPER_ADMIN', 'HR_ADMIN', 'RECRUITER']}>
            <Shell>
              <OffersPage />
            </Shell>
          </ProtectedRoute>
        }
      />

      <Route
        path="/performance/goals"
        element={
          <ProtectedRoute>
            <Shell>
              <GoalsPage />
            </Shell>
          </ProtectedRoute>
        }
      />

      <Route
        path="/performance/reviews"
        element={
          <ProtectedRoute>
            <Shell>
              <ReviewsPage />
            </Shell>
          </ProtectedRoute>
        }
      />

      <Route
        path="/announcements"
        element={
          <ProtectedRoute>
            <Shell>
              <AnnouncementsPage />
            </Shell>
          </ProtectedRoute>
        }
      />

      <Route
        path="/reports"
        element={
          <ProtectedRoute roles={['SUPER_ADMIN', 'HR_ADMIN', 'HR_MANAGER', 'FINANCE']}>
            <Shell>
              <ReportsPage />
            </Shell>
          </ProtectedRoute>
        }
      />

      <Route
        path="/settings"
        element={
          <ProtectedRoute roles={['SUPER_ADMIN', 'HR_ADMIN']}>
            <Shell>
              <SettingsPage />
            </Shell>
          </ProtectedRoute>
        }
      />

      <Route
        path="/company"
        element={
          <ProtectedRoute roles={COMPANY_ADMINS}>
            <Shell>
              <CompanyProfilePage />
            </Shell>
          </ProtectedRoute>
        }
      />

      <Route
        path="/invitations"
        element={
          <ProtectedRoute roles={INVITERS}>
            <Shell>
              <InvitationsPage />
            </Shell>
          </ProtectedRoute>
        }
      />

      <Route
        path="/users"
        element={
          <ProtectedRoute roles={HR_ROLES}>
            <Shell>
              <UsersPage />
            </Shell>
          </ProtectedRoute>
        }
      />

      <Route
        path="/leaves"
        element={
          <ProtectedRoute>
            <Shell>
              <PlaceholderPage path="/leaves" />
            </Shell>
          </ProtectedRoute>
        }
      />

      <Route
        path="/help"
        element={
          <ProtectedRoute>
            <Shell>
              <HelpCenterPage />
            </Shell>
          </ProtectedRoute>
        }
      />

      <Route path="/forbidden" element={<ForbiddenPage />} />
      <Route path="/" element={<Navigate to="/dashboard" replace />} />
      <Route path="*" element={<NotFoundPage />} />
    </Routes>
  );
}
