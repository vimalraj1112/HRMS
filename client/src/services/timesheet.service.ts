import { api, cleanQuery } from '@/lib/api';
import type { ApiMeta, ApiSuccess } from '@/types/api';
import type {
  SaveTimesheetLine,
  TimesheetApproval,
  TimesheetApprovalsQuery,
  TimesheetWeekView,
} from '@/types/project';
import type { WeeklyTimesheetQuery, WeeklyTimesheetResult } from '@/types/timesheet';
import type { Page } from './employee.service';

export async function listWeeklyTimesheets(
  query: WeeklyTimesheetQuery = {},
): Promise<WeeklyTimesheetResult> {
  const response = await api.get<ApiSuccess<WeeklyTimesheetResult>>('/timesheets/week', {
    params: cleanQuery(query),
  });
  return response.data.data;
}

/* ───────────────────────────── Project timesheets ───────────────────────────── */

export async function getTimesheetWeek(query: { weekOf?: string; employeeId?: string } = {}): Promise<TimesheetWeekView> {
  const response = await api.get<ApiSuccess<TimesheetWeekView>>('/timesheets/entries/week', { params: cleanQuery(query) });
  return response.data.data;
}

export async function saveTimesheetWeek(weekStart: string, lines: SaveTimesheetLine[]): Promise<TimesheetWeekView> {
  const response = await api.put<ApiSuccess<TimesheetWeekView>>('/timesheets/entries/week', { weekStart, lines });
  return response.data.data;
}

export async function submitTimesheetWeek(weekStart: string): Promise<TimesheetWeekView> {
  const response = await api.post<ApiSuccess<TimesheetWeekView>>('/timesheets/entries/week/submit', { weekStart });
  return response.data.data;
}

export async function listTimesheetApprovals(query: TimesheetApprovalsQuery = {}): Promise<Page<TimesheetApproval>> {
  const response = await api.get<ApiSuccess<TimesheetApproval[]>>('/timesheets/approvals', { params: cleanQuery(query) });
  return { items: response.data.data, meta: response.data.meta as ApiMeta };
}

export async function decideTimesheets(
  items: { weekId: string; projectId: string }[],
  action: 'APPROVE' | 'REJECT',
  note?: string,
): Promise<{ updated: number; status: string }> {
  const response = await api.post<ApiSuccess<{ updated: number; status: string }>>('/timesheets/approvals/decide', {
    items,
    action,
    ...(note ? { note } : {}),
  });
  return response.data.data;
}
