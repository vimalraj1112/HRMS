export type ChecklistKind = 'ONBOARDING' | 'EXIT';
export type ChecklistStatus = 'IN_PROGRESS' | 'COMPLETED' | 'CANCELLED';
export type ChecklistOwner = 'HR' | 'IT' | 'MANAGER' | 'FINANCE' | 'EMPLOYEE';
export type ChecklistTaskStatus = 'PENDING' | 'DONE' | 'SKIPPED';

export interface ChecklistEmployee {
  id: string;
  employeeCode: string;
  firstName: string;
  lastName: string;
  joiningDate: string;
  exitDate: string | null;
  status: string;
  department: { name: string } | null;
  designation: { name: string } | null;
}

export interface ChecklistTask {
  id: string;
  title: string;
  description: string | null;
  owner: ChecklistOwner;
  dueDate: string | null;
  status: ChecklistTaskStatus;
  note: string | null;
  completedAt: string | null;
  assetAssignmentId: string | null;
  overdue: boolean;
  canComplete?: boolean;
}

export interface ChecklistSummary {
  id: string;
  kind: ChecklistKind;
  status: ChecklistStatus;
  startDate: string;
  reason: string | null;
  employee: ChecklistEmployee;
  progress: { done: number; total: number };
  overdue: number;
}

export interface ChecklistDetail extends Omit<ChecklistSummary, 'overdue'> {
  tasks: ChecklistTask[];
  settlement: {
    finalMonth: { daysWorked: number; daysInMonth: number; monthlyGross: number; amount: number };
    leave: Array<{ leaveType: string; days: number; amount: number }>;
    total: number;
    note: string;
  } | null;
}

export interface MyChecklistTask extends ChecklistTask {
  checklist: { id: string; kind: ChecklistKind; startDate: string; employee: ChecklistEmployee };
}

export interface ChecklistTemplate {
  id: string;
  kind: ChecklistKind;
  name: string;
  items: Array<{ id: string; title: string; description: string | null; owner: ChecklistOwner; dueOffsetDays: number; sortOrder: number }>;
}

export const OWNER_LABELS: Record<ChecklistOwner, string> = {
  HR: 'HR',
  IT: 'IT / Admin',
  MANAGER: 'Manager',
  FINANCE: 'Finance',
  EMPLOYEE: 'Employee',
};
