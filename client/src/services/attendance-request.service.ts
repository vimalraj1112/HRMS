import { api, cleanQuery } from '@/lib/api';
import type { ApiSuccess } from '@/types/api';
import type { AttendanceRequest, AttendanceRequestPayload, AttendanceRequestStatus } from '@/types/attendance-request';
import type { Page } from './employee.service';

type Query = { page?: number; limit?: number; status?: AttendanceRequestStatus };

export async function requestCorrection(payload: AttendanceRequestPayload): Promise<AttendanceRequest> {
  const response = await api.post<ApiSuccess<AttendanceRequest>>('/attendance-requests', payload);
  return response.data.data;
}

export async function listMyCorrections(query: Query = {}): Promise<Page<AttendanceRequest>> {
  const response = await api.get<ApiSuccess<AttendanceRequest[]>>('/attendance-requests/my', { params: cleanQuery(query) });
  return { items: response.data.data, meta: response.data.meta as Page<AttendanceRequest>['meta'] };
}

export async function listCorrectionInbox(query: Query = {}): Promise<Page<AttendanceRequest>> {
  const response = await api.get<ApiSuccess<AttendanceRequest[]>>('/attendance-requests/inbox', { params: cleanQuery(query) });
  return { items: response.data.data, meta: response.data.meta as Page<AttendanceRequest>['meta'] };
}

export async function decideCorrection(id: string, payload: { decision: 'APPROVE' | 'REJECT'; remark?: string }): Promise<AttendanceRequest> {
  const response = await api.post<ApiSuccess<AttendanceRequest>>(`/attendance-requests/${id}/decision`, payload);
  return response.data.data;
}

export async function cancelCorrection(id: string): Promise<AttendanceRequest> {
  const response = await api.post<ApiSuccess<AttendanceRequest>>(`/attendance-requests/${id}/cancel`);
  return response.data.data;
}
