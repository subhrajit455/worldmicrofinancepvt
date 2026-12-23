import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, it, expect, beforeAll, beforeEach, afterEach, afterAll, vi } from 'vitest';
import { MonthlyEmi } from '../../../backend/src/models/MonthlyEmi.js';
import { createDueRowsForAll } from '../../../backend/src/services/emiScheduleService.js';
import { validateSeedConfig } from '../../../backend/src/scripts/seed.js';
import { resolveClientIp } from '../../../backend/src/middleware/clientIp.js';
import { connectTestDb, clearTestDb, disconnectTestDb } from '../../helpers/db.js';
import { seedCustomer, seedEmi } from '../../helpers/seed.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const backendDir = path.resolve(__dirname, '../../../backend');

function runProdEnvCheck(extraEnv) {
  const env = {
    ...process.env,
    NODE_ENV: 'production',
    APP_NAME: 'World Micro Finance Private Limited',
    APP_BASE_URL: 'https://xyz.in',
    PORT: '5099',
    MONGO_URI: 'mongodb://127.0.0.1:27017/autopay_recovery_test?replicaSet=rs0&directConnection=true',
    TRUST_CLOUDFLARE: 'true',
    EMI_JOB_ENABLED: 'false',
    JWT_ADMIN_SECRET: 'a'.repeat(32),
    JWT_PAY_SECRET: 'b'.repeat(32),
    OTP_HMAC_SECRET: 'c'.repeat(32),
    TWO_FACTOR_ENC_KEY: 'd'.repeat(64),
    SEED_ADMIN_EMAIL: 'owner@company-domain.in',
    SEED_ADMIN_PASSWORD: 'StrongProdPassword123',
    WHATSAPP_PROVIDER: 'fast2sms',
    FAST2SMS_API_KEY: 'fast2sms_test_api_key_value',
    FAST2SMS_WHATSAPP_PHONE_NUMBER_ID: '579519398574288',
    FAST2SMS_WHATSAPP_OTP_MESSAGE_ID: '9',
    RAZORPAY_KEY_ID: 'rzp_live_1234567890abcd',
    RAZORPAY_KEY_SECRET: '1234567890abcdef12345678',
    RAZORPAY_WEBHOOK_SECRET: 'whsec_1234567890abcdefghij',
    SMTP_HOST: 'smtp.example.com',
    SMTP_PORT: '587',
    SMTP_SECURE: 'false',
    SMTP_USER: 'mailer',
    SMTP_PASS: 'strong-smtp-password',
    MAIL_FROM: 'receipts@company-domain.in',
    COMPANY_ADDRESS: '123 Finance Street, Mumbai',
    COMPANY_GSTIN: '27ABCDE1234F1Z5',
    ...extraEnv
  };

  for (const [k, v] of Object.entries(extraEnv)) {
    if (v === undefined) {
      delete env[k];
    }
  }

  return spawnSync(process.execPath, ['--input-type=module', '-e', "import './src/config/env.js';"], {
    cwd: backendDir,
    env,
    encoding: 'utf8'
  });
}

describe('daily EMI job and production config/security refusals', () => {
  beforeAll(async () => {
    await connectTestDb();
  });

  beforeEach(async () => {
    await clearTestDb();
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-18T06:00:00.000Z'));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  afterAll(async () => {
    await disconnectTestDb();
  });

  it('createDueRowsForAll creates missing due rows once, skips inactive customers, and preserves existing rows', async () => {
    const active = await seedCustomer({
      loanNumber: 'JOB001',
      loanStartDate: new Date('2026-09-05T00:00:00.000Z'),
      durationMonths: 6,
      emiAmount: 500000,
      emiDueDay: 5,
      isActive: true
    });
    const existingPaid = await seedEmi({
      customer: active,
      month: '2026-10',
      dueDate: new Date('2026-10-05T00:00:00.000Z'),
      amount: 450000,
      status: 'paid',
      paidVia: 'manual'
    });

    await seedCustomer({
      loanNumber: 'JOBINACT01',
      loanStartDate: new Date('2026-09-05T00:00:00.000Z'),
      durationMonths: 6,
      emiDueDay: 5,
      isActive: false
    });

    const first = await createDueRowsForAll();
    // Due months on 2026-12-18: 2026-10 (already exists), 2026-11, 2026-12 -> 2 created
    expect(first).toEqual({ customers: 1, created: 2 });

    const second = await createDueRowsForAll();
    expect(second).toEqual({ customers: 1, created: 0 });

    const untouched = await MonthlyEmi.findById(existingPaid._id).lean();
    expect(untouched.status).toBe('paid');
    expect(untouched.amount).toBe(450000);
    expect(await MonthlyEmi.countDocuments({ loanNumber: 'JOBINACT01' })).toBe(0);
  });

  it('refuses unsafe production environment variables (mock WhatsApp, missing Fast2SMS vars, test Razorpay key, missing company/SMTP, short secrets)', () => {
    const rValidProd = runProdEnvCheck({ FAST2SMS_WHATSAPP_PHONE_NUMBER_ID: '' });
    expect(rValidProd.status).toBe(0);

    const rMock = runProdEnvCheck({ WHATSAPP_PROVIDER: 'mock' });
    expect(rMock.status).not.toBe(0);
    expect(rMock.stderr).toMatch(/WHATSAPP_PROVIDER=mock is not allowed in production/);

    const rMissingFast2Sms = runProdEnvCheck({
      WHATSAPP_PROVIDER: 'fast2sms',
      FAST2SMS_API_KEY: '',
      FAST2SMS_WHATSAPP_OTP_MESSAGE_ID: ''
    });
    expect(rMissingFast2Sms.status).not.toBe(0);
    expect(rMissingFast2Sms.stderr).toMatch(/Missing required Fast2SMS WhatsApp variable\(s\)/);

    const rTestKey = runProdEnvCheck({ RAZORPAY_KEY_ID: 'rzp_test_1234567890' });
    expect(rTestKey.status).not.toBe(0);
    expect(rTestKey.stderr).toMatch(/Test Razorpay keys/);

    const rCompany = runProdEnvCheck({ COMPANY_ADDRESS: '', COMPANY_GSTIN: '' });
    expect(rCompany.status).not.toBe(0);
    expect(rCompany.stderr).toMatch(/COMPANY_ADDRESS is required in production/);
    expect(rCompany.stderr).toMatch(/COMPANY_GSTIN is required in production/);

    const rSmtp = runProdEnvCheck({
      SMTP_HOST: undefined,
      SMTP_USER: undefined,
      SMTP_PASS: undefined,
      MAIL_FROM: undefined
    });
    expect(rSmtp.status).not.toBe(0);
    expect(rSmtp.stderr).toMatch(/Complete SMTP settings.*required in production/);

    const rSecrets = runProdEnvCheck({
      JWT_ADMIN_SECRET: 'short',
      RAZORPAY_WEBHOOK_SECRET: 'short',
      RAZORPAY_KEY_SECRET: 'short'
    });
    expect(rSecrets.status).not.toBe(0);
    expect(rSecrets.stderr).toMatch(/JWT_ADMIN_SECRET must be at least 32 characters/);
    expect(rSecrets.stderr).toMatch(/RAZORPAY_WEBHOOK_SECRET must be at least 20 characters/);
  });

  it('enforces seed guards, loopback Nginx real-IP logic, and production cookie flags', () => {
    expect(() =>
      validateSeedConfig({
        NODE_ENV: 'production',
        SEED_ADMIN_EMAIL: 'owner@company-domain.in',
        SEED_ADMIN_PASSWORD: 'ChangeMe1234'
      })
    ).toThrow(/SEED_ADMIN_PASSWORD must be at least 12 characters/);

    expect(() =>
      validateSeedConfig({
        NODE_ENV: 'production',
        SEED_ADMIN_EMAIL: 'admin@xyz.in',
        SEED_ADMIN_PASSWORD: 'VeryStrongPassword123'
      })
    ).toThrow(/cannot use the placeholder @xyz\.in domain/);

    expect(
      resolveClientIp({
        socket: { remoteAddress: '127.0.0.1' },
        headers: { 'cf-connecting-ip': '198.51.100.99' }
      })
    ).toBe('127.0.0.1');

    expect(
      resolveClientIp({
        socket: { remoteAddress: '127.0.0.1' },
        headers: { 'x-real-ip': '203.0.113.77', 'cf-connecting-ip': '198.51.100.99' }
      })
    ).toBe('203.0.113.77');

    expect(
      resolveClientIp(
        {
          socket: { remoteAddress: '10.20.1.5' },
          headers: {
            'x-forwarded-for': '198.51.100.1, 172.64.0.10',
            'cf-connecting-ip': '203.0.113.45'
          }
        },
        { trustCloudflare: true, trustPrivateProxy: true }
      )
    ).toBe('203.0.113.45');

    expect(
      resolveClientIp(
        {
          socket: { remoteAddress: '10.20.1.5' },
          headers: {
            'x-forwarded-for': '8.8.8.8, 198.51.100.22',
            'cf-connecting-ip': '1.2.3.4'
          }
        },
        { trustCloudflare: true, trustPrivateProxy: true }
      )
    ).toBe('198.51.100.22');

    const authCtrlSrc = fs.readFileSync(
      path.join(backendDir, 'src/controllers/admin/authController.js'),
      'utf8'
    );
    assert.match(authCtrlSrc, /secure:\s*env\.NODE_ENV === 'production'/);
  });
});
