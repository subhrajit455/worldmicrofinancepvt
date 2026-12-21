import { z } from 'zod';

const objectIdSchema = z
  .string()
  .regex(/^[0-9a-fA-F]{24}$/, 'Invalid EMI ID');

const monthSchema = z
  .string()
  .trim()
  .regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'Month must be in YYYY-MM format');

export const listEmisValidator = {
  query: z
    .object({
      month: monthSchema,
      status: z.enum(['pending', 'failed', 'paid']).optional(),
      q: z.string().trim().max(100).optional(),
      page: z.coerce.number().int().min(1).default(1),
      limit: z.coerce.number().int().min(1).max(100).default(25)
    })
    .strict()
};

export const listAwaitingUpdateValidator = {
  query: z
    .object({
      q: z.string().trim().max(100).optional(),
      month: monthSchema.optional(),
      page: z.coerce.number().int().min(1).default(1),
      limit: z.coerce.number().int().min(1).max(100).default(25)
    })
    .strict()
};

export const generateEmisValidator = {
  body: z
    .object({
      month: monthSchema
    })
    .strict()
};

export const updateEmiStatusValidator = {
  params: z.object({ id: objectIdSchema }).strict(),
  body: z
    .object({
      status: z.enum(['pending', 'failed', 'paid']),
      reason: z.string().trim().max(500).optional()
    })
    .strict()
};

export const bulkUpdateEmiStatusValidator = {
  body: z
    .object({
      ids: z
        .array(objectIdSchema)
        .min(1, 'Select at least one EMI')
        .max(500, 'Maximum 500 EMIs per bulk update'),
      status: z.enum(['failed', 'pending', 'paid']),
      reason: z.string().trim().max(500).optional(),
      expectedStatus: z.enum(['pending', 'failed']).optional()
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
