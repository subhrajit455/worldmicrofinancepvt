import { z } from 'zod';

const objectIdSchema = z
  .string()
  .regex(/^[0-9a-fA-F]{24}$/, 'Invalid EMI ID');

const MAX_ADJUSTMENT_PAISE = 100_000_000;

const gstPercentSchema = z
  .number()
  .min(0, 'GST percent must be between 0 and 100')
  .max(100, 'GST percent must be between 0 and 100')
  .refine(
    (v) => Math.abs(v * 100 - Math.round(v * 100)) < 1e-8,
    'GST percent may have at most 2 decimal places'
  );

const settingsFieldsSchema = z
  .object({
    mode: z.enum(['per_day', 'fixed']),
    amount: z.number().int('Amount must be integer paise').min(0),
    graceDays: z.number().int('Grace days must be a whole number').min(0).max(365),
    maxCap: z.number().int('Max cap must be integer paise').min(0),
    gstPercent: gstPercentSchema
  })
  .strict();

export const updateChargeSettingsValidator = {
  body: settingsFieldsSchema
};

export const adjustChargeValidator = {
  body: z
    .object({
      emiId: objectIdSchema,
      type: z.enum(['add', 'waive', 'waive_all']),
      amount: z
        .number()
        .int('Adjustment amount must be integer paise')
        .min(1, 'Adjustment amount must be greater than 0')
        .max(MAX_ADJUSTMENT_PAISE, 'Adjustment amount cannot exceed Rs 10,00,000')
        .optional(),
      reason: z
        .string()
        .trim()
        .min(5, 'Reason must be at least 5 characters')
        .max(500)
    })
    .strict()
    .superRefine((data, ctx) => {
      if (data.type === 'waive_all' && data.amount !== undefined) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['amount'],
          message: 'Amount is not allowed for waive_all'
        });
      }
      if ((data.type === 'add' || data.type === 'waive') && data.amount === undefined) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['amount'],
          message: 'Amount is required for add and waive'
        });
      }
    })
};

export const removeAdjustmentValidator = {
  body: z
    .object({
      emiId: objectIdSchema,
      reason: z
        .string()
        .trim()
        .min(5, 'Reason must be at least 5 characters')
        .max(500)
    })
    .strict()
};

export const previewChargeValidator = {
  body: z
    .object({
      settings: settingsFieldsSchema,
      emiAmount: z.number().int().min(1, 'EMI amount must be greater than 0'),
      lateDays: z.number().int().min(0, 'Late days cannot be negative'),
      adjustment: z
        .object({
          type: z.enum(['add', 'waive', 'waive_all']),
          amount: z
            .number()
            .int()
            .min(1)
            .max(MAX_ADJUSTMENT_PAISE)
            .optional()
        })
        .strict()
        .nullable()
        .optional()
    })
    .strict()
};
