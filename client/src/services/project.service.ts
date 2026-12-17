import { api, cleanQuery } from '@/lib/api';
import type { ApiMeta, ApiSuccess } from '@/types/api';
import type {
  MemberPayload,
  MyProjects,
  Project,
  ProjectDetail,
  ProjectListQuery,
  ProjectPayload,
} from '@/types/project';
import type { Page } from './employee.service';

export async function listProjects(query: ProjectListQuery = {}): Promise<Page<Project>> {
  const response = await api.get<ApiSuccess<Project[]>>('/projects', { params: cleanQuery(query) });
  return { items: response.data.data, meta: response.data.meta as ApiMeta };
}

export async function getProject(id: string): Promise<ProjectDetail> {
  const response = await api.get<ApiSuccess<ProjectDetail>>(`/projects/${id}`);
  return response.data.data;
}

export async function myProjects(): Promise<MyProjects> {
  const response = await api.get<ApiSuccess<MyProjects>>('/projects/mine');
  return response.data.data;
}

export async function createProject(payload: ProjectPayload): Promise<Project> {
  const response = await api.post<ApiSuccess<Project>>('/projects', payload);
  return response.data.data;
}

export async function updateProject(id: string, payload: Partial<ProjectPayload>): Promise<Project> {
  const response = await api.patch<ApiSuccess<Project>>(`/projects/${id}`, payload);
  return response.data.data;
}

export async function deleteProject(id: string): Promise<{ id: string }> {
  const response = await api.delete<ApiSuccess<{ id: string }>>(`/projects/${id}`);
  return response.data.data;
}

export async function upsertProjectMembers(id: string, members: MemberPayload[]): Promise<ProjectDetail> {
  const response = await api.post<ApiSuccess<ProjectDetail>>(`/projects/${id}/members`, { members });
  return response.data.data;
}

export async function removeProjectMembers(id: string, employeeIds: string[]): Promise<ProjectDetail> {
  const response = await api.delete<ApiSuccess<ProjectDetail>>(`/projects/${id}/members`, { data: { employeeIds } });
  return response.data.data;
}
