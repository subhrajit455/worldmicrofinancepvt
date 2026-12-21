import { z } from 'zod';
import { isWithinStartDateBounds, parseIsoDateString } from '../utils/dates.js';
import {
  normalizeEmail,
  normalizeLoanNumber,
  normalizeName,
  normalizePhone,
  startsWithFormulaChar
} from '../utils/normalizers.js';

const objectIdSchema = z
  .string()
  .regex(/^[0-9a-fA-F]{24}$/, 'Invalid customer ID');

function noFormulaInjection(fieldLabel) {
  return (value) => !startsWithFormulaChar(value) || `${fieldLabel} cannot start with =, +, - or @`;
}

export const nameSchema = z
  .string()
  .refine((v) => !startsWithFormulaChar(v), 'Name cannot start with =, +, - or @')
  .transform(normalizeName)
  .pipe(
    z
      .string()
      .min(2, 'Name must be at least 2 characters')
      .max(100, 'Name must be at most 100 characters')
  );

export const phoneSchema = z
  .union([z.string(), z.number()])
  .transform(normalizePhone)
  .pipe(
    z
      .string()
      .regex(/^[6-9]\d{9}$/, 'Phone must be a valid 10-digit Indian mobile number')
  );

export const emailSchema = z
  .string()
  .refine((v) => !startsWithFormulaChar(v), 'Email cannot start with =, +, - or @')
  .transform(normalizeEmail)
  .pipe(
    z.union([
      z.literal(''),
      z.string().email('Enter a valid email address').max(150)
    ])
  )
  .optional()
  .transform((v) => (v === '' ? undefined : v));

export const loanNumberSchema = z
  .string()
  .refine((v) => !startsWithFormulaChar(v), 'Loan number cannot start with =, +, - or @')
  .transform(normalizeLoanNumber)
  .pipe(
    z
      .string()
      .min(4, 'Loan number must be at least 4 characters')
      .max(30, 'Loan number must be at most 30 characters')
      .regex(
        /^[A-Z0-9/-]+$/,
        'Loan number may contain only letters, digits, dashes, or slashes'
      )
  );

export const loanStartDateSchema = z
  .string()
  .transform((v) => parseIsoDateString(v))
  .refine((d) => d !== null, 'Loan start date must be a valid YYYY-MM-DD date')
  .refine(
    (d) => isWithinStartDateBounds(d),
    'Loan start date must be between 2000-01-01 and 1 year from today'
  );

export const durationMonthsSchema = z.coerce
  .number()
  .int('Duration must be a whole number of months')
  .min(1, 'Duration must be between 1 and 120 months')
  .max(120, 'Duration must be between 1 and 120 months');

export const emiAmountSchema = z.coerce
  .number()
  .int('EMI amount must be integer paise')
  .min(1, 'EMI amount must be greater than 0');

export const emiDueDaySchema = z.coerce
  .number()
  .int('EMI due day must be a whole number')
  .min(1, 'EMI due day must be between 1 and 28')
  .max(28, 'EMI due day must be between 1 and 28');

export const customerFieldsSchema = z.object({
  name: nameSchema,
  phone: phoneSchema,
  email: emailSchema,
  loanNumber: loanNumberSchema,
  loanStartDate: loanStartDateSchema,
  durationMonths: durationMonthsSchema,
  emiAmount: emiAmountSchema,
  emiDueDay: emiDueDaySchema
});

export const listCustomersValidator = {
  query: z
    .object({
      q: z.string().trim().max(100).optional(),
      isActive: z
        .enum(['true', 'false'])
        .transform((value) => value === 'true')
        .optional(),
      page: z.coerce.number().int().min(1).default(1),
      limit: z.coerce.number().int().min(1).max(100).default(25)
    })
    .strict()
};

export const customerIdValidator = {
  params: z.object({ id: objectIdSchema }).strict()
};

export const createCustomerValidator = {
  body: customerFieldsSchema.strict()
};

export const updateCustomerValidator = {
  params: z.object({ id: objectIdSchema }).strict(),
  body: z
    .object({
      name: nameSchema.optional(),
      phone: phoneSchema.optional(),
      email: emailSchema,
      loanNumber: z.any().optional(),
      loanStartDate: loanStartDateSchema.optional(),
      durationMonths: durationMonthsSchema.optional(),
      emiAmount: emiAmountSchema.optional(),
      emiDueDay: emiDueDaySchema.optional(),
      isActive: z.boolean().optional()
    })
    .strict()
    .refine((data) => data.loanNumber === undefined, {
      path: ['loanNumber'],
      message: 'Loan number cannot be changed after creation'
    })
    .refine(
      (data) =>
        Object.keys(data).some((key) => key !== 'loanNumber' && data[key] !== undefined),
      {
        message: 'At least one field must be updated'
      }
    )
};

export const bulkUploadQueryValidator = {
  query: z
    .object({
      dryRun: z
        .enum(['true', 'false'])
        .transform((value) => value === 'true')
        .default('false')
    })
    .strict()
};

const monthSchema = z
  .string()
  .trim()
  .regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'Month must be in YYYY-MM format');

export const generateCustomerEmisValidator = {
  params: z.object({ id: objectIdSchema }).strict(),
  body: z
    .object({
      throughMonth: monthSchema.optional(),
      markEarlierPaid: z
        .object({
          beforeMonth: monthSchema,
          reason: z
            .string()
            .trim()
            .min(5, 'Reason must be at least 5 characters')
            .max(500)
        })
        .strict()
        .optional()
    })
    .strict()
};

export const updateCustomerMonthEmiStatusValidator = {
  params: z
    .object({
      id: objectIdSchema,
      month: monthSchema
    })
    .strict(),
  body: z
    .object({
      status: z.enum(['pending', 'failed', 'paid']),
      reason: z.string().trim().max(500).optional()
    })
    .strict()
};

export const bulkUpdateCustomerMonthsStatusValidator = {
  params: z.object({ id: objectIdSchema }).strict(),
  body: z
    .object({
      months: z
        .array(monthSchema)
        .min(1, 'Select at least one month')
        .max(120, 'Maximum 120 months per update'),
      status: z.enum(['pending', 'failed', 'paid']),
      reason: z.string().trim().max(500).optional()
    })
    .strict()
    .superRefine((data, ctx) => {
      if (data.status === 'paid' && (!data.reason || data.reason.trim().length < 5)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['reason'],
          message: 'Reason (at least 5 characters) is required when marking EMIs as paid'
        });
      }
    })
};

export { noFormulaInjection };
