import type { Role } from './api';

export type CompanyStatus = 'PENDING_VERIFICATION' | 'PENDING_APPROVAL' | 'ACTIVE' | 'SUSPENDED' | 'REJECTED';

export interface CompanyProfile {
  id: string;
  name: string;
  slug: string;
  email: string;
  phone: string | null;
  address: string | null;
  employeeCodePrefix: string;
  status: CompanyStatus;
  /** Path under the API prefix, or null. */
  logoUrl: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface CompanyProfileInput {
  name?: string;
  email?: string;
  phone?: string;
  address?: string;
  employeeCodePrefix?: string;
}

export interface RegisterCompanyInput {
  companyName: string;
  companyEmail: string;
  phone?: string;
  address?: string;
  adminFirstName: string;
  adminLastName: string;
  adminEmail: string;
  password: string;
  logo?: File | null;
}

export interface RegisterCompanyResult {
  companyId: string;
  status: CompanyStatus;
  verificationEmailSent: boolean;
}

/* Platform console */

export interface PlatformCompany extends CompanyProfile {
  emailVerifiedAt: string | null;
  approvedAt: string | null;
  statusReason: string | null;
  userCount: number;
  employeeCount: number;
  admin: { email: string; name: string | null } | null;
}

export interface PlatformStats {
  companies: {
    total: number;
    active: number;
    pendingApproval: number;
    pendingVerification: number;
    suspended: number;
    rejected: number;
    newLast30Days: number;
  };
  users: number;
  employees: number;
}

export type CompanyStatusChange = 'ACTIVE' | 'SUSPENDED' | 'REJECTED';

/** The status changes the server allows from each status (mirrors ALLOWED in companies.service). */
export const ALLOWED_STATUS_CHANGES: Record<CompanyStatus, CompanyStatusChange[]> = {
  PENDING_VERIFICATION: ['ACTIVE', 'REJECTED'],
  PENDING_APPROVAL: ['ACTIVE', 'REJECTED'],
  ACTIVE: ['SUSPENDED'],
  SUSPENDED: ['ACTIVE'],
  REJECTED: ['ACTIVE'],
};

export const COMPANY_STATUS_LABELS: Record<CompanyStatus, string> = {
  PENDING_VERIFICATION: 'Awaiting email',
  PENDING_APPROVAL: 'Awaiting approval',
  ACTIVE: 'Active',
  SUSPENDED: 'Suspended',
  REJECTED: 'Rejected',
};

/* Invitations */

export type InvitationStatus = 'PENDING' | 'ACCEPTED' | 'REVOKED';

export interface Invitation {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  role: Role;
  status: InvitationStatus;
  expiresAt: string;
  acceptedAt: string | null;
  createdAt: string;
  invitedById: string | null;
  isExpired: boolean;
}

export interface InvitationInput {
  email: string;
  firstName: string;
  lastName: string;
  role: Role;
}

export interface InvitationLinkResult {
  invitation: Invitation;
  emailSent: boolean;
  /** Only when email is off: the one-time link to share. It cannot be fetched again. */
  inviteUrl: string | null;
}

export interface InvitationPreview {
  companyName: string;
  email: string;
  firstName: string;
  lastName: string;
  role: Role;
  expiresAt: string;
}
