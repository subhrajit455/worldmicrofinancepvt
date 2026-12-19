import path from 'node:path';
import dotenv from 'dotenv';
import { z } from 'zod';
import { passwordSchema } from '../validators/passwordPolicy.js';

dotenv.config({ path: path.resolve(import.meta.dirname, '../../.env') });

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(5000),
  MONGO_URI: z.string().trim().min(1, 'MONGO_URI is required'),
  TRUST_CLOUDFLARE: z
    .enum(['true', 'false'])
    .default('true')
    .transform((value) => value === 'true'),
  JWT_ADMIN_SECRET: z
    .string()
    .min(32, 'JWT_ADMIN_SECRET must be at least 32 characters'),
  TWO_FACTOR_ENC_KEY: z
    .string()
    .regex(
      /^[0-9a-fA-F]{64}$/,
      'TWO_FACTOR_ENC_KEY must be exactly 64 hex characters (32 bytes)'
    ),
  SEED_ADMIN_EMAIL: z
    .string()
    .trim()
    .email('SEED_ADMIN_EMAIL must be a valid email'),
  SEED_ADMIN_PASSWORD: passwordSchema
});

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  const issues = parsed.error.issues
    .map((issue) => `  - ${issue.path.join('.') || 'env'}: ${issue.message}`)
    .join('\n');
  console.error(`Invalid environment configuration:\n${issues}`);
  process.exit(1);
}

export const env = Object.freeze(parsed.data);
