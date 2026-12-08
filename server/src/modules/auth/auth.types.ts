import type { Role } from '@prisma/client';

export interface AuthEmployeeSummary {
  id: string;
  employeeCode: string;
  firstName: string;
  lastName: string;
  profilePhotoUrl: string | null;
  department: { id: string; name: string } | null;
  designation: { id: string; name: string } | null;
}

/** The company workspace the account belongs to (shown in the header after sign-in). */
export interface AuthCompanySummary {
  id: string;
  name: string;
  slug: string;
  /** Public URL of the company logo, or null when none is uploaded. */
  logoUrl: string | null;
}

export interface AuthUserPayload {
  id: string;
  email: string;
  role: Role;
  mustChangePassword: boolean;
  /** Platform operators manage companies and have no company or employee record. */
  isPlatformAdmin: boolean;
  company: AuthCompanySummary | null;
  employee: AuthEmployeeSummary | null;
  /**
   * What this account may do, from the server's role map. Clients use it only to
   * hide what would be refused; every request is still authorised on the server.
   */
  permissions: string[];
}

export interface AuthTokensPayload {
  accessToken: string;
  expiresIn: number;
}

export interface AuthResult {
  user: AuthUserPayload;
  tokens: AuthTokensPayload;
}

/** Internal session returned by the service. The refresh token is only ever placed in an httpOnly cookie. */
export interface AuthSession extends AuthResult {
  refreshToken: string;
  refreshTokenExpiresAt: Date;
}

export const REFRESH_COOKIE_NAME = 'slhrms_rt';
export const REFRESH_COOKIE_PATH = '/api/v1/auth';
