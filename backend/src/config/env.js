import path from 'node:path';
import dotenv from 'dotenv';
import { z } from 'zod';
import { parseCorsOrigins } from '../middleware/cors.js';
import { passwordSchema } from '../validators/passwordPolicy.js';

dotenv.config({ path: path.resolve(import.meta.dirname, '../../.env') });

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  APP_NAME: z.string().trim().min(1, 'APP_NAME is required'),
  APP_BASE_URL: z.string().trim().url('APP_BASE_URL must be a valid URL').optional(),
  PORT: z.coerce.number().int().min(1).max(65535).default(5000),
  MONGO_URI: z.string().trim().min(1, 'MONGO_URI is required'),
  TRUST_CLOUDFLARE: z
    .enum(['true', 'false'])
    .default('true')
    .transform((value) => value === 'true'),
  TRUST_PROXY_PRIVATE: z
    .enum(['true', 'false'])
    .default('false')
    .transform((value) => value === 'true'),
  EMI_JOB_ENABLED: z
    .enum(['true', 'false'])
    .default('true')
    .transform((value) => value === 'true'),
  JWT_ADMIN_SECRET: z
    .string()
    .min(32, 'JWT_ADMIN_SECRET must be at least 32 characters'),
  JWT_PAY_SECRET: z
    .string()
    .min(32, 'JWT_PAY_SECRET must be at least 32 characters'),
  OTP_HMAC_SECRET: z
    .string()
    .min(32, 'OTP_HMAC_SECRET must be at least 32 characters'),
  TWO_FACTOR_ENC_KEY: z
    .string()
    .regex(
      /^[0-9a-fA-F]{64}$/,
      'TWO_FACTOR_ENC_KEY must be exactly 64 hex characters (32 bytes)'
    ),
  WHATSAPP_PROVIDER: z.enum(['mock', 'fast2sms']).default('mock'),
  FAST2SMS_API_KEY: z.string().trim().optional(),
  FAST2SMS_WHATSAPP_PHONE_NUMBER_ID: z.string().trim().optional(),
  FAST2SMS_WHATSAPP_OTP_MESSAGE_ID: z.string().trim().optional(),
  OTP_EXPIRY_MINUTES: z.coerce.number().int().min(1).default(5),
  OTP_MAX_ATTEMPTS: z.coerce.number().int().min(1).default(5),
  OTP_RESEND_COOLDOWN_SECONDS: z.coerce.number().int().min(0).default(60),
  OTP_RESEND_MAX_PER_HOUR: z.coerce.number().int().min(1).default(3),
  PAY_SESSION_MINUTES: z.coerce.number().int().min(1).default(15),
  RAZORPAY_KEY_ID: z
    .string()
    .trim()
    .min(1, 'RAZORPAY_KEY_ID is required')
    .regex(
      /^rzp_(test|live)_/,
      'RAZORPAY_KEY_ID must start with rzp_test_ or rzp_live_'
    ),
  RAZORPAY_KEY_SECRET: z.string().trim().min(1, 'RAZORPAY_KEY_SECRET is required'),
  RAZORPAY_WEBHOOK_SECRET: z
    .string()
    .trim()
    .min(20, 'RAZORPAY_WEBHOOK_SECRET must be at least 20 characters'),
  SEED_ADMIN_EMAIL: z
    .string()
    .trim()
    .email('SEED_ADMIN_EMAIL must be a valid email'),
  SEED_ADMIN_PASSWORD: passwordSchema,
  SMTP_HOST: z.string().trim().optional(),
  SMTP_PORT: z.coerce.number().int().min(1).max(65535).optional(),
  SMTP_SECURE: z.enum(['true', 'false']).optional(),
  SMTP_USER: z.string().trim().optional(),
  SMTP_PASS: z.string().trim().optional(),
  MAIL_FROM: z.string().trim().email().optional(),
  COMPANY_ADDRESS: z.string().trim().optional(),
  COMPANY_GSTIN: z.string().trim().optional(),
  SUPPORT_EMAIL: z.string().trim().email().optional(),
  CORS_ORIGINS: z
    .string()
    .optional()
    .default('')
    .transform((value, ctx) => {
      try {
        return parseCorsOrigins(value);
      } catch (err) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: err.message
        });
        return z.NEVER;
      }
    })
});

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  const issues = parsed.error.issues
    .map((issue) => `  - ${issue.path.join('.') || 'env'}: ${issue.message}`)
    .join('\n');
  console.error(`Invalid environment configuration:\n${issues}`);
  process.exit(1);
}

const data = parsed.data;
const hasHost = Boolean(data.SMTP_HOST);
const hasUser = Boolean(data.SMTP_USER);
const hasPass = Boolean(data.SMTP_PASS);
const hasFrom = Boolean(data.MAIL_FROM);

if (!hasHost && (hasUser || hasPass || hasFrom)) {
  console.error(
    'Invalid environment configuration:\n  - SMTP_HOST is required when SMTP_USER, SMTP_PASS or MAIL_FROM is set.'
  );
  process.exit(1);
}

if (hasHost) {
  const missing = [];
  if (!hasFrom) missing.push('MAIL_FROM');
  if (data.NODE_ENV === 'production') {
    if (!hasUser) missing.push('SMTP_USER');
    if (!hasPass) missing.push('SMTP_PASS');
  } else if (hasUser !== hasPass) {
    missing.push(hasUser ? 'SMTP_PASS' : 'SMTP_USER');
  }
  if (missing.length > 0) {
    console.error(
      `Invalid environment configuration:\n  - Missing required SMTP variable(s): ${missing.join(', ')}`
    );
    process.exit(1);
  }
}

if (data.WHATSAPP_PROVIDER === 'fast2sms') {
  const missingFast2Sms = [];
  if (!data.FAST2SMS_API_KEY) missingFast2Sms.push('FAST2SMS_API_KEY');
  if (!data.FAST2SMS_WHATSAPP_OTP_MESSAGE_ID) {
    missingFast2Sms.push('FAST2SMS_WHATSAPP_OTP_MESSAGE_ID');
  }
  if (missingFast2Sms.length > 0) {
    console.error(
      `Invalid environment configuration:\n  - Missing required Fast2SMS WhatsApp variable(s): ${missingFast2Sms.join(', ')}`
    );
    process.exit(1);
  }
}

if (data.NODE_ENV === 'production') {
  const prodErrors = [];
  if (data.WHATSAPP_PROVIDER === 'mock') {
    prodErrors.push('WHATSAPP_PROVIDER=mock is not allowed in production.');
  }
  if (!data.RAZORPAY_KEY_ID.startsWith('rzp_live_')) {
    prodErrors.push('Test Razorpay keys (rzp_test_*) are not allowed in production.');
  }
  if (data.RAZORPAY_KEY_SECRET.length < 16) {
    prodErrors.push('RAZORPAY_KEY_SECRET is too short for production (minimum 16 characters).');
  }
  if (!data.COMPANY_ADDRESS) {
    prodErrors.push('COMPANY_ADDRESS is required in production.');
  }
  if (!data.COMPANY_GSTIN) {
    prodErrors.push('COMPANY_GSTIN is required in production.');
  }
  if (!hasHost || !hasUser || !hasPass || !hasFrom) {
    prodErrors.push('Complete SMTP settings (SMTP_HOST, SMTP_USER, SMTP_PASS, MAIL_FROM) are required in production.');
  }
  if (prodErrors.length > 0) {
    console.error(
      `Refusing to start in production:\n${prodErrors.map((e) => `  - ${e}`).join('\n')}`
    );
    process.exit(1);
  }
} else if (data.RAZORPAY_KEY_ID.startsWith('rzp_live_')) {
  console.error('Refusing to start: RAZORPAY_KEY_ID is a live key but NODE_ENV is not production.');
  process.exit(1);
}

export const env = Object.freeze(data);

console.info(`Razorpay mode: ${env.RAZORPAY_KEY_ID.startsWith('rzp_live_') ? 'live' : 'test'}`);
