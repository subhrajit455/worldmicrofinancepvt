import { z } from 'zod';

const objectIdSchema = z
  .string()
  .regex(/^[0-9a-fA-F]{24}$/, 'Invalid ID');

const paymentIdSchema = z
  .string()
  .trim()
  .regex(/^pay_[A-Za-z0-9]+$/, 'Invalid payment ID');

const monthSchema = z
  .string()
  .trim()
  .regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'Month must be in YYYY-MM format');

const dateSchema = z
  .string()
  .trim()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must be in YYYY-MM-DD format');

export const listPaymentsValidator = {
  query: z
    .object({
      status: z.enum(['created', 'paid', 'expired']).optional(),
      from: dateSchema.optional(),
      to: dateSchema.optional(),
      q: z.string().trim().max(100).optional(),
      flagged: z.enum(['true', 'false']).optional(),
      page: z.coerce.number().int().min(1).default(1),
      limit: z.coerce.number().int().min(1).max(100).default(25)
    })
    .strict()
};

export const getPaymentValidator = {
  params: z.object({ id: objectIdSchema }).strict()
};

export const receiptPaymentIdValidator = {
  params: z.object({ paymentId: paymentIdSchema }).strict()
};

export const resendReceiptValidator = {
  params: z.object({ id: objectIdSchema }).strict()
};

export const resolveReviewValidator = {
  params: z.object({ id: objectIdSchema }).strict(),
  body: z
    .object({
      note: z.string().trim().min(5, 'Note must be at least 5 characters').max(1000)
    })
    .strict()
};

export const exportReportValidator = {
  query: z
    .object({
      type: z.enum(['payments', 'paid_list', 'failed_list']),
      format: z.enum(['xlsx', 'pdf']),
      month: monthSchema.optional(),
      from: dateSchema.optional(),
      to: dateSchema.optional()
    })
    .strict()
    .refine(
      (data) => {
        if (data.type === 'failed_list') {
          return Boolean(data.month);
        }
        if (data.month) {
          return true;
        }
        return Boolean(data.from) && Boolean(data.to);
      },
      {
        message:
          'payments and paid_list require month or from+to; failed_list requires month',
        path: ['month']
      }
    )
    .refine(
      (data) => {
        if (data.type === 'failed_list') {
          return true;
        }
        if (data.month) {
          return true;
        }
        if (data.from && data.to) {
          return true;
        }
        return true;
      },
      { message: 'Invalid date parameters', path: ['from'] }
    )
};

export const dashboardSummaryValidator = {
  query: z
    .object({
      month: monthSchema.optional()
    })
    .strict()
};
