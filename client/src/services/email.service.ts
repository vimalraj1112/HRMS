import { api, cleanQuery } from '@/lib/api';
import type { ApiSuccess } from '@/types/api';
import type { EmailConfig, EmailConfigPayload, EmailLogEntry, EmailStatus } from '@/types/email';
import type { Page } from './employee.service';

export async function getEmailConfig(): Promise<EmailConfig> {
  const response = await api.get<ApiSuccess<EmailConfig>>('/email/config');
  return response.data.data;
}

export async function updateEmailConfig(payload: EmailConfigPayload): Promise<EmailConfig> {
  const response = await api.put<ApiSuccess<EmailConfig>>('/email/config', payload);
  return response.data.data;
}

export async function sendTestEmail(to: string): Promise<{ sent: true; provider: string; messageId: string | null }> {
  const response = await api.post<ApiSuccess<{ sent: true; provider: string; messageId: string | null }>>('/email/test', { to });
  return response.data.data;
}

export async function listEmailLogs(query: { page?: number; limit?: number; status?: EmailStatus } = {}): Promise<Page<EmailLogEntry>> {
  const response = await api.get<ApiSuccess<EmailLogEntry[]>>('/email/logs', { params: cleanQuery(query) });
  return { items: response.data.data, meta: response.data.meta as Page<EmailLogEntry>['meta'] };
}

export async function retryEmail(id: string): Promise<{ status: EmailStatus; error: string | null }> {
  const response = await api.post<ApiSuccess<{ status: EmailStatus; error: string | null }>>(`/email/logs/${id}/retry`);
  return response.data.data;
}
