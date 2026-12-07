import { api, cleanQuery } from '@/lib/api';
import type { ApiSuccess } from '@/types/api';
import type { EmailConfig, EmailConfigPayload, EmailLogEntry, EmailStatus } from '@/types/email';
import type { Page } from './employee.service';

/**
 * Which email sender: a company's own (`/email`), or the platform sender
 * (`/platform/email`) used for registration emails and by companies without one.
 */
export type EmailScope = 'company' | 'platform';
const baseFor = (scope: EmailScope) => (scope === 'platform' ? '/platform/email' : '/email');

export async function getEmailConfig(scope: EmailScope = 'company'): Promise<EmailConfig> {
  const response = await api.get<ApiSuccess<EmailConfig>>(`${baseFor(scope)}/config`);
  return response.data.data;
}

export async function updateEmailConfig(payload: EmailConfigPayload, scope: EmailScope = 'company'): Promise<EmailConfig> {
  const response = await api.put<ApiSuccess<EmailConfig>>(`${baseFor(scope)}/config`, payload);
  return response.data.data;
}

export async function sendTestEmail(to: string, scope: EmailScope = 'company'): Promise<{ sent: true; provider: string; messageId: string | null }> {
  const response = await api.post<ApiSuccess<{ sent: true; provider: string; messageId: string | null }>>(`${baseFor(scope)}/test`, { to });
  return response.data.data;
}

export async function listEmailLogs(
  query: { page?: number; limit?: number; status?: EmailStatus } = {},
  scope: EmailScope = 'company',
): Promise<Page<EmailLogEntry>> {
  const response = await api.get<ApiSuccess<EmailLogEntry[]>>(`${baseFor(scope)}/logs`, { params: cleanQuery(query) });
  return { items: response.data.data, meta: response.data.meta as Page<EmailLogEntry>['meta'] };
}

export async function retryEmail(id: string, scope: EmailScope = 'company'): Promise<{ status: EmailStatus; error: string | null }> {
  const response = await api.post<ApiSuccess<{ status: EmailStatus; error: string | null }>>(`${baseFor(scope)}/logs/${id}/retry`);
  return response.data.data;
}
