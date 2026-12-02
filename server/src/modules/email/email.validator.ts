import { z } from 'zod';
import { emailSchema, idParamSchema, paginationQuerySchema } from '../../validators/common.validator';

const optionalText = (max: number) => z.string().trim().max(max).optional();

/**
 * Secrets (SMTP password, Brevo API key) are write-only: leave them out or
 * blank to keep the stored value.
 */
export const updateEmailConfigSchema = z
  .object({
    provider: z.enum(['DISABLED', 'SMTP', 'BREVO']),
    fromName: z.string().trim().max(120).default(''),
    fromEmail: z.union([emailSchema, z.literal('')]).default(''),
    replyTo: z.union([emailSchema, z.literal('')]).optional(),
    smtpHost: optionalText(255),
    smtpPort: z.coerce.number().int().min(1).max(65535).optional(),
    smtpSecure: z.boolean().optional(),
    smtpUser: optionalText(255),
    smtpPassword: z.string().max(500).optional(),
    brevoApiKey: z.string().trim().max(500).optional(),
    notifyOnAlerts: z.boolean().default(true),
  })
  .superRefine((value, ctx) => {
    if (value.provider === 'DISABLED') return;
    if (!value.fromName) ctx.addIssue({ code: 'custom', path: ['fromName'], message: 'Sender name is required' });
    if (!value.fromEmail) ctx.addIssue({ code: 'custom', path: ['fromEmail'], message: 'Sender email is required' });
    if (value.provider === 'SMTP') {
      if (!value.smtpHost) ctx.addIssue({ code: 'custom', path: ['smtpHost'], message: 'SMTP host is required' });
      if (!value.smtpPort) ctx.addIssue({ code: 'custom', path: ['smtpPort'], message: 'SMTP port is required' });
    }
  });

export const sendTestEmailSchema = z.object({ to: emailSchema });

export const listEmailLogsQuerySchema = paginationQuerySchema.extend({
  status: z.enum(['QUEUED', 'SENT', 'FAILED']).optional(),
});

export const emailLogIdParamSchema = idParamSchema;

export type UpdateEmailConfigBody = z.infer<typeof updateEmailConfigSchema>;
export type SendTestEmailBody = z.infer<typeof sendTestEmailSchema>;
export type ListEmailLogsQuery = z.infer<typeof listEmailLogsQuerySchema>;
