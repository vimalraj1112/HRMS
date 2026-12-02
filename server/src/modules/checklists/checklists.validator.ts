import { z } from 'zod';
import { dateOnlySchema, idParamSchema } from '../../validators/common.validator';

const owner = z.enum(['HR', 'IT', 'MANAGER', 'FINANCE', 'EMPLOYEE']);

export const updateTemplateSchema = z.object({
  name: z.string().trim().min(2).max(120),
  items: z
    .array(
      z.object({
        title: z.string().trim().min(2, 'Each step needs a title').max(160),
        description: z.string().trim().max(500).optional(),
        owner,
        dueOffsetDays: z.coerce.number().int().min(-180).max(180),
      }),
    )
    .min(1, 'Keep at least one step')
    .max(50),
});

export const startOnboardingSchema = z.object({ employeeId: z.string().uuid() });

export const startExitSchema = z.object({
  employeeId: z.string().uuid(),
  lastWorkingDay: dateOnlySchema,
  reason: z.string().trim().max(500).optional(),
});

export const updateTaskSchema = z.object({
  status: z.enum(['PENDING', 'DONE', 'SKIPPED']),
  note: z.string().trim().max(500).optional(),
});

export const listChecklistsQuerySchema = z.object({
  kind: z.enum(['ONBOARDING', 'EXIT']).optional(),
  status: z.enum(['IN_PROGRESS', 'COMPLETED', 'CANCELLED']).optional(),
});

export const checklistIdSchema = idParamSchema;

export type UpdateTemplateBody = z.infer<typeof updateTemplateSchema>;
export type StartExitBody = z.infer<typeof startExitSchema>;
export type UpdateTaskBody = z.infer<typeof updateTaskSchema>;
export type ListChecklistsQuery = z.infer<typeof listChecklistsQuerySchema>;
