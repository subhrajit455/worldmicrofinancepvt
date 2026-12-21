import { z } from 'zod';
import { loanNumberSchema } from './customerValidator.js';

export const lookupValidator = {
  body: z.object({ loanNumber: loanNumberSchema }).strict()
};

export const resendOtpValidator = {
  body: z.object({ loanNumber: loanNumberSchema }).strict()
};

export const verifyOtpValidator = {
  body: z
    .object({
      loanNumber: loanNumberSchema,
      otp: z.string().regex(/^\d{6}$/, 'OTP must be exactly 6 digits')
    })
    .strict()
};

export const createOrderValidator = {
  body: z
    .object({
      expectedTotal: z
        .number()
        .int()
        .nonnegative()
        .optional()
        .describe('Expected total in paise, used only to detect amount changes')
    })
    .strict()
};

export const statusValidator = {
  params: z
    .object({
      orderId: z.string().regex(/^order_[A-Za-z0-9]+$/, 'Invalid order ID')
    })
    .strict()
};
