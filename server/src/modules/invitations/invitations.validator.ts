import { z } from 'zod';
import { ROLES } from '../../config/rbac';
import { emailSchema, idParamSchema, paginationQuerySchema, passwordSchema } from '../../validators/common.validator';

export const createInvitationSchema = z.object({
  email: emailSchema,
  firstName: z.string().trim().min(1).max(80),
  lastName: z.string().trim().min(1).max(80),
  role: z.enum(ROLES).default('EMPLOYEE'),
});
export type CreateInvitationBody = z.infer<typeof createInvitationSchema>;

export const listInvitationsQuerySchema = paginationQuerySchema.extend({
  status: z.enum(['PENDING', 'ACCEPTED', 'REVOKED']).optional(),
});
export type ListInvitationsQuery = z.infer<typeof listInvitationsQuerySchema>;

export const invitationIdParamSchema = idParamSchema;

export const invitationTokenQuerySchema = z.object({ token: z.string().trim().min(20).max(200) });
export type InvitationTokenQuery = z.infer<typeof invitationTokenQuerySchema>;

export const acceptInvitationSchema = z.object({
  token: z.string().trim().min(20).max(200),
  password: passwordSchema,
});
export type AcceptInvitationBody = z.infer<typeof acceptInvitationSchema>;
