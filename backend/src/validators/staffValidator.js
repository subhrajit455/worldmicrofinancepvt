import { z } from 'zod';
import { passwordSchema } from './passwordPolicy.js';

const objectIdSchema = z
  .string()
  .regex(/^[0-9a-fA-F]{24}$/, 'Invalid staff ID');

export const listStaffValidator = {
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

export const createStaffValidator = {
  body: z
    .object({
      name: z.string().trim().min(2, 'Name must be at least 2 characters').max(100),
      email: z.string().trim().email('Enter a valid email address'),
      role: z.enum(['superadmin', 'staff']),
      temporaryPassword: passwordSchema
    })
    .strict()
};

export const updateStaffValidator = {
  params: z.object({ id: objectIdSchema }).strict(),
  body: z
    .object({
      name: z.string().trim().min(2, 'Name must be at least 2 characters').max(100).optional(),
      role: z.enum(['superadmin', 'staff']).optional(),
      isActive: z.boolean().optional()
    })
    .strict()
    .refine((data) => Object.keys(data).length > 0, {
      message: 'At least one field must be updated'
    })
};

export const resetStaffPasswordValidator = {
  params: z.object({ id: objectIdSchema }).strict()
};
