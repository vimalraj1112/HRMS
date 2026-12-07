import { api, cleanQuery } from '@/lib/api';
import type { ApiSuccess } from '@/types/api';
import type {
  CompanyProfile,
  CompanyProfileInput,
  CompanyStatus,
  CompanyStatusChange,
  PlatformCompany,
  PlatformStats,
  RegisterCompanyInput,
  RegisterCompanyResult,
} from '@/types/company';
import type { Page } from './employee.service';

/** The default JSON header would stop the browser adding its multipart boundary. */
const MULTIPART = { headers: { 'Content-Type': undefined } };

/* Public registration */

export async function registerCompany(input: RegisterCompanyInput): Promise<RegisterCompanyResult> {
  const form = new FormData();
  const { logo, ...fields } = input;
  for (const [key, value] of Object.entries(fields)) {
    if (typeof value === 'string' && value.trim() !== '') form.append(key, value);
  }
  if (logo) form.append('logo', logo);
  const response = await api.post<ApiSuccess<RegisterCompanyResult>>('/companies/register', form, MULTIPART);
  return response.data.data;
}

export async function verifyCompanyEmail(token: string): Promise<{ status: CompanyStatus }> {
  const response = await api.post<ApiSuccess<{ status: CompanyStatus }>>('/companies/verify-email', { token });
  return response.data.data;
}

/* The signed-in user's company */

export async function getMyCompany(): Promise<CompanyProfile> {
  const response = await api.get<ApiSuccess<CompanyProfile>>('/company');
  return response.data.data;
}

export async function updateMyCompany(input: CompanyProfileInput): Promise<CompanyProfile> {
  const response = await api.patch<ApiSuccess<CompanyProfile>>('/company', input);
  return response.data.data;
}

export async function replaceMyLogo(file: File): Promise<CompanyProfile> {
  const form = new FormData();
  form.append('logo', file);
  const response = await api.put<ApiSuccess<CompanyProfile>>('/company/logo', form, MULTIPART);
  return response.data.data;
}

export async function removeMyLogo(): Promise<CompanyProfile> {
  const response = await api.delete<ApiSuccess<CompanyProfile>>('/company/logo');
  return response.data.data;
}

/* Platform console */

export async function getPlatformStats(): Promise<PlatformStats> {
  const response = await api.get<ApiSuccess<PlatformStats>>('/platform/stats');
  return response.data.data;
}

export async function listPlatformCompanies(
  query: { page?: number; limit?: number; status?: CompanyStatus; search?: string } = {},
): Promise<Page<PlatformCompany>> {
  const response = await api.get<ApiSuccess<PlatformCompany[]>>('/platform/companies', { params: cleanQuery(query) });
  return { items: response.data.data, meta: response.data.meta as Page<PlatformCompany>['meta'] };
}

export async function changeCompanyStatus(id: string, status: CompanyStatusChange, reason?: string): Promise<PlatformCompany> {
  const response = await api.patch<ApiSuccess<PlatformCompany>>(`/platform/companies/${id}/status`, {
    status,
    ...(reason?.trim() ? { reason: reason.trim() } : {}),
  });
  return response.data.data;
}
