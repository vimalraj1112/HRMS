import type { PageQuery } from './hr';

export type BillingType = 'BILLABLE' | 'NON_BILLABLE' | 'EXCEPTIONAL';
export type ProjectStatus = 'ACTIVE' | 'ON_HOLD' | 'COMPLETED' | 'ARCHIVED';
export type TimesheetEntryStatus = 'DRAFT' | 'SUBMITTED' | 'APPROVED' | 'REJECTED';
/** A week with no time logged yet is EMPTY; otherwise it takes its lines' most urgent status. */
export type TimesheetWeekStatus = 'EMPTY' | TimesheetEntryStatus;

export const BILLING_LABELS: Record<BillingType, string> = {
  BILLABLE: 'Billable',
  NON_BILLABLE: 'Non-billable',
  EXCEPTIONAL: 'Exceptional',
};

export const PROJECT_STATUS_LABELS: Record<ProjectStatus, string> = {
  ACTIVE: 'Active',
  ON_HOLD: 'On hold',
  COMPLETED: 'Completed',
  ARCHIVED: 'Archived',
};

export interface PersonRef {
  id: string;
  employeeCode: string;
  firstName: string;
  lastName: string;
}

export interface Project {
  id: string;
  code: string;
  name: string;
  clientName: string | null;
  description: string | null;
  defaultBillingType: BillingType;
  status: ProjectStatus;
  startDate: string | null;
  endDate: string | null;
  createdAt: string;
  updatedAt: string;
  department: { id: string; name: string; code: string };
  manager: PersonRef;
  _count: { members: number };
}

export interface ProjectMember {
  id: string;
  role: string | null;
  allocationPercent: number | null;
  startDate: string | null;
  endDate: string | null;
  employee: PersonRef & {
    status: string;
    department: { id: string; name: string } | null;
    designation: { id: string; name: string } | null;
  };
}

export interface ProjectDetail extends Project {
  members: ProjectMember[];
}

export interface ProjectListQuery extends PageQuery {
  departmentId?: string;
  managerId?: string;
  status?: ProjectStatus;
}

export interface ProjectPayload {
  code: string;
  name: string;
  departmentId: string;
  managerId: string;
  clientName?: string | null;
  description?: string | null;
  defaultBillingType: BillingType;
  status: ProjectStatus;
  startDate?: string | null;
  endDate?: string | null;
}

export interface MemberPayload {
  employeeId: string;
  role?: string | null;
  allocationPercent?: number | null;
  startDate?: string | null;
  endDate?: string | null;
}

/** A project the signed-in employee can log time to. */
export interface LoggableProject {
  id: string;
  code: string;
  name: string;
  clientName: string | null;
  defaultBillingType: BillingType;
  startDate: string | null;
  endDate: string | null;
  department: { id: string; name: string; code: string };
  manager: PersonRef;
  membership: { role: string | null; startDate: string | null; endDate: string | null };
}

export interface MyProjects {
  member: LoggableProject[];
  managed: { id: string; code: string; name: string; status: ProjectStatus; department: { id: string; name: string } }[];
}

/* ───────────────────────────── Project timesheets ───────────────────────────── */

export interface BillingTotals {
  billableMinutes: number;
  nonBillableMinutes: number;
  exceptionalMinutes: number;
  totalMinutes: number;
}

export interface TimesheetLine {
  projectId: string;
  project: {
    id: string;
    code: string;
    name: string;
    clientName: string | null;
    managerId: string;
    department: { id: string; name: string; code: string };
    manager: PersonRef;
  };
  billingType: BillingType;
  description: string | null;
  status: TimesheetEntryStatus;
  editable: boolean;
  decisionNote: string | null;
  decidedAt: string | null;
  approver: PersonRef | null;
  /** Minutes by ISO date. */
  days: Record<string, number>;
  totalMinutes: number;
}

export interface TimesheetGridDay {
  date: string;
  weekday: string;
  standardMinutes: number;
  attendedMinutes: number;
  attendanceStatus: string;
  isWeeklyOff: boolean;
  isHoliday: boolean;
  holidayName: string | null;
  isLeave: boolean;
  leaveType: string | null;
  isFuture: boolean;
  loggedMinutes: number;
}

export interface TimesheetWeekView {
  employee: PersonRef & { department: { id: string; name: string } | null };
  week: {
    id: string | null;
    start: string;
    end: string;
    status: TimesheetWeekStatus;
    submittedAt: string | null;
    isCurrentWeek: boolean;
  };
  days: TimesheetGridDay[];
  lines: TimesheetLine[];
  totals: BillingTotals;
  projects: LoggableProject[];
}

export interface SaveTimesheetLine {
  projectId: string;
  billingType: BillingType;
  description?: string;
  days: { date: string; minutes: number }[];
}

export interface TimesheetApproval {
  weekId: string;
  projectId: string;
  weekStart: string;
  submittedAt: string | null;
  employee: (PersonRef & { department: { id: string; name: string } | null }) | null;
  project: TimesheetLine['project'] | null;
  status: TimesheetWeekStatus;
  totals: BillingTotals;
  lines: TimesheetLine[];
}

export interface TimesheetApprovalsQuery extends PageQuery {
  status?: TimesheetEntryStatus | 'ALL';
  weekOf?: string;
  projectId?: string;
  departmentId?: string;
  employeeId?: string;
}
