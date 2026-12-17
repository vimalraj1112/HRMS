import { z } from 'zod';
import { dateOnlySchema, paginationQuerySchema } from '../../validators/common.validator';

export const weeklyTimesheetQuerySchema = paginationQuerySchema.extend({
  /** Any date inside the requested Monday-Sunday week. Defaults to the current week. */
  weekOf: dateOnlySchema.optional(),
  employeeId: z.string().uuid().optional(),
  departmentId: z.string().uuid().optional(),
});

export type WeeklyTimesheetQuery = z.infer<typeof weeklyTimesheetQuerySchema>;

/* ───────────────────────────── Project timesheets ───────────────────────────── */

export const BILLING_TYPES = ['BILLABLE', 'NON_BILLABLE', 'EXCEPTIONAL'] as const;
export const ENTRY_STATUSES = ['DRAFT', 'SUBMITTED', 'APPROVED', 'REJECTED'] as const;

/** One day can hold at most 24 hours across every line. */
export const MAX_DAY_MINUTES = 24 * 60;

const isMonday = (value: string) => new Date(`${value}T00:00:00.000Z`).getUTCDay() === 1;

export const timesheetWeekQuerySchema = z.object({
  /** Any date inside the requested Monday-Sunday week. Defaults to the current week. */
  weekOf: dateOnlySchema.optional(),
  /** Someone else's timesheet (HR, or a manager for their team). Defaults to one's own. */
  employeeId: z.string().uuid().optional(),
});

const lineSchema = z
  .object({
    projectId: z.string().uuid(),
    billingType: z.enum(BILLING_TYPES),
    description: z.string().trim().max(500).optional().transform((value) => value || undefined),
    days: z
      .array(
        z.object({
          date: dateOnlySchema,
          minutes: z.number().int('Minutes must be a whole number').min(0).max(MAX_DAY_MINUTES),
        }),
      )
      .max(7),
  })
  .refine((line) => line.billingType !== 'EXCEPTIONAL' || Boolean(line.description), {
    message: 'Exceptional time needs a reason',
    path: ['description'],
  })
  .refine((line) => new Set(line.days.map((day) => day.date)).size === line.days.length, {
    message: 'Each day can appear only once in a line',
    path: ['days'],
  });

/** Replaces every line of the week that is still editable (draft or rejected). */
export const saveTimesheetWeekSchema = z.object({
  weekStart: dateOnlySchema.refine(isMonday, 'The week must start on a Monday'),
  lines: z.array(lineSchema).max(50),
});

export const submitTimesheetWeekSchema = z.object({
  weekStart: dateOnlySchema.refine(isMonday, 'The week must start on a Monday'),
});

export const timesheetApprovalsQuerySchema = paginationQuerySchema.extend({
  status: z.enum([...ENTRY_STATUSES, 'ALL']).default('SUBMITTED'),
  weekOf: dateOnlySchema.optional(),
  projectId: z.string().uuid().optional(),
  departmentId: z.string().uuid().optional(),
  employeeId: z.string().uuid().optional(),
});

export const decideTimesheetSchema = z
  .object({
    /** Each item is one employee's lines on one project for one week. */
    items: z
      .array(z.object({ weekId: z.string().uuid(), projectId: z.string().uuid() }))
      .min(1)
      .max(100),
    action: z.enum(['APPROVE', 'REJECT']),
    note: z.string().trim().max(500).optional(),
  })
  .refine((body) => body.action !== 'REJECT' || Boolean(body.note), {
    message: 'Say why the time is rejected',
    path: ['note'],
  });

export type TimesheetWeekQuery = z.infer<typeof timesheetWeekQuerySchema>;
export type SaveTimesheetWeekBody = z.infer<typeof saveTimesheetWeekSchema>;
export type SubmitTimesheetWeekBody = z.infer<typeof submitTimesheetWeekSchema>;
export type TimesheetApprovalsQuery = z.infer<typeof timesheetApprovalsQuerySchema>;
export type DecideTimesheetBody = z.infer<typeof decideTimesheetSchema>;
