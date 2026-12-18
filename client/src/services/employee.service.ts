import { api, cleanQuery } from '@/lib/api';
import type { ApiMeta, ApiSuccess } from '@/types/api';
import type {
  EmployeeDetail,
  EmployeeListQuery,
  EmployeePayload,
  EmployeeStatus,
  EmployeeSummary,
  EmployeeUpdatePayload,
  StatusChangePayload,
} from '@/types/hr';

export interface Page<T> {
  items: T[];
  meta: ApiMeta;
}

export async function listEmployees(query: EmployeeListQuery = {}): Promise<Page<EmployeeSummary>> {
  const response = await api.get<ApiSuccess<EmployeeSummary[]>>('/employees', { params: cleanQuery(query) });
  return { items: response.data.data, meta: response.data.meta as ApiMeta };
}

/** The server caps a page at 100 rows. */
const MAX_PAGE_SIZE = 100;

/**
 * Every employee matching the query, fetched 100 at a time. For pickers that
 * must list the whole company; the API rejects a single page above 100.
 */
export async function listAllEmployees(query: Omit<EmployeeListQuery, 'page' | 'limit'> = {}): Promise<Page<EmployeeSummary>> {
  const first = await listEmployees({ ...query, page: 1, limit: MAX_PAGE_SIZE });
  const items = [...first.items];
  for (let page = 2; page <= first.meta.totalPages; page += 1) {
    const next = await listEmployees({ ...query, page, limit: MAX_PAGE_SIZE });
    items.push(...next.items);
  }
  return { items, meta: { ...first.meta, page: 1, limit: items.length, totalPages: 1, hasNext: false, hasPrev: false } };
}

export async function getEmployee(id: string): Promise<EmployeeDetail> {
  const response = await api.get<ApiSuccess<EmployeeDetail>>(`/employees/${id}`);
  return response.data.data;
}

export async function createEmployee(payload: EmployeePayload): Promise<EmployeeDetail> {
  const response = await api.post<ApiSuccess<EmployeeDetail>>('/employees', payload);
  return response.data.data;
}

export async function updateEmployee(id: string, payload: EmployeeUpdatePayload): Promise<EmployeeDetail> {
  const response = await api.patch<ApiSuccess<EmployeeDetail>>(`/employees/${id}`, payload);
  return response.data.data;
}

export async function changeEmployeeStatus(id: string, payload: StatusChangePayload): Promise<{ id: string; status: EmployeeStatus }> {
  const response = await api.patch<ApiSuccess<{ id: string; status: EmployeeStatus }>>(`/employees/${id}/status`, payload);
  return response.data.data;
}

export async function deleteEmployee(id: string): Promise<{ id: string }> {
  const response = await api.delete<ApiSuccess<{ id: string }>>(`/employees/${id}`);
  return response.data.data;
}
