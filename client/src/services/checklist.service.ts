import { api } from '@/lib/api';
import type { ApiSuccess } from '@/types/api';
import type {
  ChecklistDetail,
  ChecklistKind,
  ChecklistOwner,
  ChecklistStatus,
  ChecklistSummary,
  ChecklistTaskStatus,
  ChecklistTemplate,
  MyChecklistTask,
} from '@/types/checklist';

export async function listChecklists(query: { kind?: ChecklistKind; status?: ChecklistStatus } = {}): Promise<ChecklistSummary[]> {
  const response = await api.get<ApiSuccess<ChecklistSummary[]>>('/checklists', { params: query });
  return response.data.data;
}

export async function getChecklist(id: string): Promise<ChecklistDetail> {
  const response = await api.get<ApiSuccess<ChecklistDetail>>(`/checklists/${id}`);
  return response.data.data;
}

export async function myChecklistTasks(): Promise<MyChecklistTask[]> {
  const response = await api.get<ApiSuccess<MyChecklistTask[]>>('/checklists/tasks/my');
  return response.data.data;
}

export async function updateChecklistTask(id: string, payload: { status: ChecklistTaskStatus; note?: string }): Promise<ChecklistDetail> {
  const response = await api.patch<ApiSuccess<ChecklistDetail>>(`/checklists/tasks/${id}`, payload);
  return response.data.data;
}

export async function startExit(payload: { employeeId: string; lastWorkingDay: string; reason?: string }): Promise<ChecklistDetail> {
  const response = await api.post<ApiSuccess<ChecklistDetail>>('/checklists/exit', payload);
  return response.data.data;
}

export async function startOnboarding(employeeId: string): Promise<ChecklistDetail> {
  const response = await api.post<ApiSuccess<ChecklistDetail>>('/checklists/onboarding', { employeeId });
  return response.data.data;
}

export async function cancelChecklist(id: string): Promise<ChecklistDetail> {
  const response = await api.post<ApiSuccess<ChecklistDetail>>(`/checklists/${id}/cancel`);
  return response.data.data;
}

export async function listChecklistTemplates(): Promise<ChecklistTemplate[]> {
  const response = await api.get<ApiSuccess<ChecklistTemplate[]>>('/checklists/templates');
  return response.data.data;
}

export async function saveChecklistTemplate(
  id: string,
  payload: { name: string; items: Array<{ title: string; description?: string; owner: ChecklistOwner; dueOffsetDays: number }> },
): Promise<ChecklistTemplate> {
  const response = await api.put<ApiSuccess<ChecklistTemplate>>(`/checklists/templates/${id}`, payload);
  return response.data.data;
}
