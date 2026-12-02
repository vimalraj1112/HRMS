import { z } from 'zod';
import { dateOnlySchema, idParamSchema, paginationQuerySchema } from '../../validators/common.validator';

const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Use the 24 hour HH:MM format');

export const createAttendanceRequestSchema = z
  .object({
    date: dateOnlySchema,
    checkIn: time.optional(),
    checkOut: time.optional(),
    reason: z.string().trim().min(5, 'Say briefly what happened (at least 5 characters)').max(500),
  })
  .refine((value) => value.checkIn !== undefined || value.checkOut !== undefined, {
    path: ['checkOut'],
    message: 'Give the check-in time, the check-out time, or both',
  });

export const decideAttendanceRequestSchema = z
  .object({
    decision: z.enum(['APPROVE', 'REJECT']),
    remark: z.string().trim().max(500).optional(),
  })
  .refine((value) => value.decision === 'APPROVE' || (value.remark && value.remark.length >= 3), {
    path: ['remark'],
    message: 'Give a reason when declining',
  });

export const listAttendanceRequestsQuerySchema = paginationQuerySchema.extend({
  status: z.enum(['PENDING', 'APPROVED', 'REJECTED', 'CANCELLED']).optional(),
});

export const attendanceRequestIdSchema = idParamSchema;

export type CreateAttendanceRequestBody = z.infer<typeof createAttendanceRequestSchema>;
export type DecideAttendanceRequestBody = z.infer<typeof decideAttendanceRequestSchema>;
export type ListAttendanceRequestsQuery = z.infer<typeof listAttendanceRequestsQuerySchema>;
