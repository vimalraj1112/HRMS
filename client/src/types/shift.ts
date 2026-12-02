export type ShiftColor = 'emerald' | 'sky' | 'violet' | 'amber' | 'rose' | 'slate';

export interface Shift {
  id: string;
  name: string;
  code: string;
  startTime: string;
  endTime: string;
  breakMinutes: number;
  graceMinutes: number;
  halfDayMinutes: number;
  /** 0 = Sunday … 6 = Saturday. */
  weeklyOffDays: number[];
  color: ShiftColor;
  isDefault: boolean;
  isActive: boolean;
  lateAfter: string;
  expectedWorkMinutes: number;
  overnight: boolean;
  assignedCount?: number;
}

export interface ShiftPayload {
  name: string;
  code: string;
  startTime: string;
  endTime: string;
  breakMinutes: number;
  graceMinutes: number;
  halfDayMinutes: number;
  weeklyOffDays: number[];
  color: ShiftColor;
  isDefault?: boolean;
  isActive?: boolean;
}

export interface RosterEntry {
  id: string;
  employeeCode: string;
  firstName: string;
  lastName: string;
  department: { id: string; name: string } | null;
  designation: { id: string; name: string } | null;
  shift: Shift | null;
  isDefault: boolean;
  since: string | null;
  upcoming: { effectiveFrom: string; shift: Shift } | null;
}
