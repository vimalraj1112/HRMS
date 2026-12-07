import { z } from 'zod';
import type { AuthUser } from '@/types/api';

/** Same password rules the server enforces, so problems show before submitting. */
export const passwordRules = z
  .string()
  .min(8, 'Use at least 8 characters')
  .max(128, 'Use at most 128 characters')
  .regex(/[a-z]/, 'Include a lowercase letter')
  .regex(/[A-Z]/, 'Include an uppercase letter')
  .regex(/[0-9]/, 'Include a number');

/** Where a signed-in user starts: platform administrators have no company workspace. */
export function homePathFor(user: Pick<AuthUser, 'isPlatformAdmin'> | null | undefined): string {
  return user?.isPlatformAdmin ? '/platform' : '/dashboard';
}
