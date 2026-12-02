import { z } from 'zod';
import { dateOnlySchema, idParamSchema, paginationQuerySchema } from '../../validators/common.validator';
import { expectedWorkMinutes } from './shift.rules';

const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Use the 24 hour HH:MM format');
const COLORS = ['emerald', 'sky', 'violet', 'amber', 'rose', 'slate'] as const;

const shiftFields = {
  name: z.string().trim().min(2, 'Name is too short').max(80),
  code: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z0-9_-]{1,20}$/, 'Use up to 20 letters, numbers, - or _'),
  startTime: time,
  endTime: time,
  breakMinutes: z.coerce.number().int().min(0).max(240),
  graceMinutes: z.coerce.number().int().min(0).max(120),
  halfDayMinutes: z.coerce.number().int().min(0).max(720),
  weeklyOffDays: z
    .array(z.number().int().min(0).max(6))
    .max(6, 'At least one working day is needed')
    .refine((days) => new Set(days).size === days.length, 'Each weekly off can only be listed once'),
  color: z.enum(COLORS),
  isDefault: z.boolean(),
};

const timingsMakeSense = (value: { startTime?: string; endTime?: string; breakMinutes?: number; halfDayMinutes?: number }) => {
  if (!value.startTime || !value.endTime) return true;
  if (value.startTime === value.endTime) return false;
  const expected = expectedWorkMinutes({ startTime: value.startTime, endTime: value.endTime, breakMinutes: value.breakMinutes ?? 0 });
  return value.halfDayMinutes === undefined || value.halfDayMinutes <= expected;
};

export const createShiftSchema = z
  .object({
    ...shiftFields,
    breakMinutes: shiftFields.breakMinutes.default(60),
    graceMinutes: shiftFields.graceMinutes.default(15),
    halfDayMinutes: shiftFields.halfDayMinutes.default(240),
    weeklyOffDays: shiftFields.weeklyOffDays.default([0, 6]),
    color: shiftFields.color.default('emerald'),
    isDefault: shiftFields.isDefault.default(false),
  })
  .refine(timingsMakeSense, {
    path: ['halfDayMinutes'],
    message: 'Start and end must differ, and the half-day threshold cannot be longer than the working hours',
  });

export const updateShiftSchema = z
  .object({
    name: shiftFields.name.optional(),
    code: shiftFields.code.optional(),
    startTime: shiftFields.startTime.optional(),
    endTime: shiftFields.endTime.optional(),
    breakMinutes: shiftFields.breakMinutes.optional(),
    graceMinutes: shiftFields.graceMinutes.optional(),
    halfDayMinutes: shiftFields.halfDayMinutes.optional(),
    weeklyOffDays: shiftFields.weeklyOffDays.optional(),
    color: shiftFields.color.optional(),
    isDefault: z.boolean().optional(),
    isActive: z.boolean().optional(),
  })
  .refine((value) => Object.values(value).some((entry) => entry !== undefined), { message: 'Provide at least one field to update' })
  .refine(timingsMakeSense, {
    path: ['halfDayMinutes'],
    message: 'Start and end must differ, and the half-day threshold cannot be longer than the working hours',
  });

export const assignShiftSchema = z.object({
  shiftId: z.string().uuid(),
  employeeIds: z.array(z.string().uuid()).min(1, 'Pick at least one employee').max(500),
  effectiveFrom: dateOnlySchema,
});

export const listShiftsQuerySchema = z.object({
  includeInactive: z
    .union([z.boolean(), z.enum(['true', 'false'])])
    .optional()
    .transform((value) => value === true || value === 'true'),
});

export const rosterQuerySchema = paginationQuerySchema.extend({
  departmentId: z.string().uuid().optional(),
});

export const assignmentsQuerySchema = z.object({ employeeId: z.string().uuid() });

export const shiftIdParamSchema = idParamSchema;

export type CreateShiftBody = z.infer<typeof createShiftSchema>;
export type UpdateShiftBody = z.infer<typeof updateShiftSchema>;
export type AssignShiftBody = z.infer<typeof assignShiftSchema>;
export type RosterQuery = z.infer<typeof rosterQuerySchema>;
