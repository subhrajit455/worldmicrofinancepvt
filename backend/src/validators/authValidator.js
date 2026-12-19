import { z } from 'zod';
import { passwordSchema } from './passwordPolicy.js';

const totpCodeSchema = z
  .string()
  .trim()
  .regex(/^\d{6}$/, 'Code must be 6 digits');

export const loginValidator = {
  body: z
    .object({
      email: z.string().trim().email('Enter a valid email address'),
      password: z.string().min(1, 'Password is required').max(72)
    })
    .strict()
};

export const verifyTwoFactorValidator = {
  body: z
    .object({
      code: totpCodeSchema
    })
    .strict()
};

export const changePasswordValidator = {
  body: z
    .object({
      currentPassword: z.string().min(1, 'Current password is required').max(72),
      newPassword: passwordSchema
    })
    .strict()
};

export const enableTwoFactorValidator = {
  body: z
    .object({
      code: totpCodeSchema
    })
    .strict()
};

export const disableTwoFactorValidator = {
  body: z
    .object({
      password: z.string().min(1, 'Password is required').max(72),
      code: totpCodeSchema
    })
    .strict()
};
