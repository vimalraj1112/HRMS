import { z } from 'zod';
import { emailSchema, idParamSchema, paginationQuerySchema, passwordSchema, phoneSchema } from '../../validators/common.validator';

/** Multipart forms send empty fields as "", which means "not given". */
const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .transform((value) => (value ? value : undefined));

const optionalPhone = z
  .string()
  .trim()
  .optional()
  .transform((value) => (value ? value : undefined))
  .pipe(phoneSchema.optional());

export const registerCompanySchema = z.object({
  companyName: z.string().trim().min(2, 'Company name is too short').max(160),
  companyEmail: emailSchema,
  phone: optionalPhone,
  address: optionalText(500),
  adminFirstName: z.string().trim().min(1, 'Enter the administrator first name').max(80),
  adminLastName: z.string().trim().min(1, 'Enter the administrator last name').max(80),
  adminEmail: emailSchema,
  password: passwordSchema,
});
export type RegisterCompanyBody = z.infer<typeof registerCompanySchema>;

export const verifyCompanyEmailSchema = z.object({ token: z.string().trim().min(20).max(200) });
export type VerifyCompanyEmailBody = z.infer<typeof verifyCompanyEmailSchema>;

export const updateCompanySchema = z
  .object({
    name: z.string().trim().min(2).max(160).optional(),
    email: emailSchema.optional(),
    phone: z.union([phoneSchema, z.literal('')]).optional(),
    address: z.string().trim().max(500).optional(),
    employeeCodePrefix: z
      .string()
      .trim()
      .toUpperCase()
      .regex(/^[A-Z]{1,6}$/, 'Use 1 to 6 letters')
      .optional(),
  })
  .refine((value) => Object.values(value).some((entry) => entry !== undefined), { message: 'Nothing to update' });
export type UpdateCompanyBody = z.infer<typeof updateCompanySchema>;

/* ───────────────────────────── Platform console ───────────────────────────── */

export const companyStatusSchema = z.enum(['PENDING_VERIFICATION', 'PENDING_APPROVAL', 'ACTIVE', 'SUSPENDED', 'REJECTED']);

export const listCompaniesQuerySchema = paginationQuerySchema.extend({
  status: companyStatusSchema.optional(),
  search: z.string().trim().max(120).optional(),
});
export type ListCompaniesQuery = z.infer<typeof listCompaniesQuerySchema>;

export const companyIdParamSchema = idParamSchema;

export const changeCompanyStatusSchema = z.object({
  status: z.enum(['ACTIVE', 'SUSPENDED', 'REJECTED']),
  reason: z.string().trim().max(500).optional(),
});
export type ChangeCompanyStatusBody = z.infer<typeof changeCompanyStatusSchema>;
