import { api, cleanQuery } from '@/lib/api';
import type { ApiSuccess } from '@/types/api';
import type { Invitation, InvitationInput, InvitationLinkResult, InvitationPreview, InvitationStatus } from '@/types/company';
import type { Page } from './employee.service';

/* The invited person, who has no account yet */

export async function previewInvitation(token: string): Promise<InvitationPreview> {
  const response = await api.get<ApiSuccess<InvitationPreview>>('/invitations/preview', { params: { token } });
  return response.data.data;
}

export async function acceptInvitation(token: string, password: string): Promise<{ email: string; companyName: string }> {
  const response = await api.post<ApiSuccess<{ email: string; companyName: string }>>('/invitations/accept', { token, password });
  return response.data.data;
}

/* Company admins */

export async function listInvitations(query: { page?: number; limit?: number; status?: InvitationStatus } = {}): Promise<Page<Invitation>> {
  const response = await api.get<ApiSuccess<Invitation[]>>('/invitations', { params: cleanQuery(query) });
  return { items: response.data.data, meta: response.data.meta as Page<Invitation>['meta'] };
}

export async function createInvitation(input: InvitationInput): Promise<InvitationLinkResult> {
  const response = await api.post<ApiSuccess<InvitationLinkResult>>('/invitations', input);
  return response.data.data;
}

export async function resendInvitation(id: string): Promise<InvitationLinkResult> {
  const response = await api.post<ApiSuccess<InvitationLinkResult>>(`/invitations/${id}/resend`);
  return response.data.data;
}

export async function revokeInvitation(id: string): Promise<Invitation> {
  const response = await api.delete<ApiSuccess<Invitation>>(`/invitations/${id}`);
  return response.data.data;
}
