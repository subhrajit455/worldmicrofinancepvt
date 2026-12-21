import { z } from 'zod';

export const listActivityLogValidator = {
  query: z
    .object({
      actorId: z
        .string()
        .regex(/^[0-9a-fA-F]{24}$/, 'Invalid actor ID')
        .optional(),
      entity: z
        .enum(['customer', 'emi', 'charge_settings', 'staff', 'auth', 'payment', 'report'])
        .optional(),
      action: z.string().trim().max(100).optional(),
      from: z
        .string()
        .regex(/^\d{4}-\d{2}-\d{2}$/, 'Invalid from date (YYYY-MM-DD)')
        .optional(),
      to: z
        .string()
        .regex(/^\d{4}-\d{2}-\d{2}$/, 'Invalid to date (YYYY-MM-DD)')
        .optional(),
      page: z.coerce.number().int().min(1).default(1),
      limit: z.coerce.number().int().min(1).max(100).default(25)
    })
    .strict()
};
