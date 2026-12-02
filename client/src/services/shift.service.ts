import { api, cleanQuery } from '@/lib/api';
import type { ApiSuccess } from '@/types/api';
import type { RosterEntry, Shift, ShiftPayload } from '@/types/shift';
import type { Page } from './employee.service';

export async function listShifts(includeInactive = false): Promise<Shift[]> {
  const response = await api.get<ApiSuccess<Shift[]>>('/shifts', { params: { includeInactive } });
  return response.data.data;
}

export async function createShift(payload: ShiftPayload): Promise<Shift> {
  const response = await api.post<ApiSuccess<Shift>>('/shifts', payload);
  return response.data.data;
}

export async function updateShift(id: string, payload: Partial<ShiftPayload>): Promise<Shift> {
  const response = await api.patch<ApiSuccess<Shift>>(`/shifts/${id}`, payload);
  return response.data.data;
}

export async function deleteShift(id: string): Promise<void> {
  await api.delete(`/shifts/${id}`);
}

export async function assignShift(payload: { shiftId: string; employeeIds: string[]; effectiveFrom: string }) {
  const response = await api.post<ApiSuccess<{ assigned: number }>>('/shifts/assign', payload);
  return response.data.data;
}

export async function getRoster(query: { page?: number; limit?: number; search?: string; departmentId?: string } = {}): Promise<Page<RosterEntry>> {
  const response = await api.get<ApiSuccess<RosterEntry[]>>('/shifts/roster', { params: cleanQuery(query) });
  return { items: response.data.data, meta: response.data.meta as Page<RosterEntry>['meta'] };
}
