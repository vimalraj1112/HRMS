import { z } from 'zod';
import { dateOnlySchema, idParamSchema, paginationQuerySchema } from '../../validators/common.validator';

export const BILLING_TYPES = ['BILLABLE', 'NON_BILLABLE', 'EXCEPTIONAL'] as const;
export const PROJECT_STATUSES = ['ACTIVE', 'ON_HOLD', 'COMPLETED', 'ARCHIVED'] as const;

export const projectIdParamSchema = idParamSchema;

export const listProjectsQuerySchema = paginationQuerySchema.extend({
  departmentId: z.string().uuid().optional(),
  managerId: z.string().uuid().optional(),
  status: z.enum(PROJECT_STATUSES).optional(),
});

const codeSchema = z
  .string()
  .trim()
  .min(2, 'Code is required')
  .max(20)
  .toUpperCase()
  .regex(/^[A-Z0-9_-]+$/, 'Code may only contain letters, numbers, dashes and underscores');

const startBeforeEnd = {
  message: 'The end date must be on or after the start date',
  path: ['endDate'],
};

const datesInOrder = (value: { startDate?: string | null; endDate?: string | null }) =>
  !value.startDate || !value.endDate || value.startDate <= value.endDate;

export const createProjectSchema = z
  .object({
    code: codeSchema,
    name: z.string().trim().min(1, 'Name is required').max(160),
    departmentId: z.string().uuid('Choose a department'),
    managerId: z.string().uuid('Choose a project manager'),
    clientName: z.string().trim().max(160).optional(),
    description: z.string().trim().max(2000).optional(),
    defaultBillingType: z.enum(BILLING_TYPES).default('BILLABLE'),
    status: z.enum(PROJECT_STATUSES).default('ACTIVE'),
    startDate: dateOnlySchema.optional(),
    endDate: dateOnlySchema.optional(),
  })
  .refine(datesInOrder, startBeforeEnd);

export const updateProjectSchema = z
  .object({
    code: codeSchema.optional(),
    name: z.string().trim().min(1).max(160).optional(),
    departmentId: z.string().uuid().optional(),
    managerId: z.string().uuid().optional(),
    clientName: z.string().trim().max(160).nullable().optional(),
    description: z.string().trim().max(2000).nullable().optional(),
    defaultBillingType: z.enum(BILLING_TYPES).optional(),
    status: z.enum(PROJECT_STATUSES).optional(),
    startDate: dateOnlySchema.nullable().optional(),
    endDate: dateOnlySchema.nullable().optional(),
  })
  .refine((value) => Object.values(value).some((entry) => entry !== undefined), {
    message: 'Provide at least one field to update',
  })
  .refine(datesInOrder, startBeforeEnd);

const memberSchema = z
  .object({
    employeeId: z.string().uuid(),
    role: z.string().trim().max(80).nullable().optional(),
    allocationPercent: z.number().int().min(0).max(100).nullable().optional(),
    startDate: dateOnlySchema.nullable().optional(),
    endDate: dateOnlySchema.nullable().optional(),
  })
  .refine(datesInOrder, startBeforeEnd);

/** Adds people to a project, or updates their role, allocation and dates when already on it. */
export const upsertMembersSchema = z.object({
  members: z.array(memberSchema).min(1, 'Choose at least one employee').max(200),
});

export const removeMembersSchema = z.object({
  employeeIds: z.array(z.string().uuid()).min(1).max(200),
});

export type ListProjectsQuery = z.infer<typeof listProjectsQuerySchema>;
export type CreateProjectBody = z.infer<typeof createProjectSchema>;
export type UpdateProjectBody = z.infer<typeof updateProjectSchema>;
export type UpsertMembersBody = z.infer<typeof upsertMembersSchema>;
export type RemoveMembersBody = z.infer<typeof removeMembersSchema>;
