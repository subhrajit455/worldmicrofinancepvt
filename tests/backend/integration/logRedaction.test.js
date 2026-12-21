import { describe, it, expect, beforeAll, beforeEach, afterEach, afterAll, vi } from 'vitest';
import request from 'supertest';
import { Payment } from '../../../backend/src/models/Payment.js';

let capturedOtp = '';
const { ordersCreateMock, sendReceiptMock } = vi.hoisted(() => ({
  ordersCreateMock: vi.fn(async ({ amount, currency, receipt }) => ({
    id: 'order_LogTest001',
    amount,
    currency,
    receipt
  })),
  sendReceiptMock: vi.fn(async () => ({
    status: 'skipped',
    at: new Date('2026-12-18T06:00:00.000Z'),
    errorCode: null
  }))
}));

vi.mock('../../../backend/src/config/razorpay.js', () => ({
  razorpay: { orders: { create: ordersCreateMock } }
}));

vi.mock('../../../backend/src/services/mailService.js', () => ({
  sendReceiptEmail: sendReceiptMock,
  isSmtpConfigured: () => false
}));

vi.mock('../../../backend/src/services/messaging/index.js', async () => {
  const { renderTemplate } = await import(
    '../../../backend/src/services/messaging/config/messageTemplates.js'
  );
  return {
    sendMessage: vi.fn(async ({ channel, templateKey, variables }) => {
      capturedOtp = variables.otp;
      renderTemplate(channel, templateKey, variables);
      return { ok: true, providerMessageId: 'mock_log_1' };
    })
  };
});

import { connectTestDb, clearTestDb, disconnectTestDb } from '../../helpers/db.js';
import { seedChargeSettings, seedCustomer, seedEmi, DEFAULT_PASSWORD, seedAdmin } from '../../helpers/seed.js';
import { buildSignedWebhook } from '../../helpers/webhookSigner.js';
import { getTestApp } from '../../helpers/appAgent.js';

describe('log redaction across auth, OTP, order creation, and webhook flows', () => {
  beforeAll(async () => {
    await connectTestDb();
  });

  beforeEach(async () => {
    await clearTestDb();
    capturedOtp = '';
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-18T06:00:00.000Z'));
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  afterAll(async () => {
    await disconnectTestDb();
  });

  it('never logs exact OTP, full 10-digit phone, customer email, password, JWTs, or webhook signature/payload', async () => {
    const app = getTestApp();
    const adminPassword = DEFAULT_PASSWORD;
    const adminEmail = 'log-admin@example.test';
    await seedAdmin({ email: adminEmail, password: adminPassword, role: 'superadmin' });
    await seedChargeSettings({ mode: 'per_day', amount: 5000, graceDays: 3, maxCap: 50000, gstPercent: 18 });

    const customerPhone = '9811223344';
    const customerEmail = 'secret.borrower@example.test';
    const cust = await seedCustomer({
      name: 'Log Privacy User',
      phone: customerPhone,
      email: customerEmail,
      loanNumber: 'LOGPRIV01',
      emiAmount: 534000
    });
    await seedEmi({
      customer: cust,
      month: '2026-11',
      dueDate: new Date('2026-11-05T00:00:00.000Z'),
      status: 'failed'
    });

    const logChunks = [];
    const origInfo = console.info;
    const origErr = console.error;
    const origStdoutWrite = process.stdout.write.bind(process.stdout);
    const origStderrWrite = process.stderr.write.bind(process.stderr);

    vi.spyOn(console, 'info').mockImplementation((...args) => {
      logChunks.push(args.map(String).join(' '));
      return origInfo.apply(console, args);
    });
    vi.spyOn(console, 'error').mockImplementation((...args) => {
      logChunks.push(args.map(String).join(' '));
      return origErr.apply(console, args);
    });
    vi.spyOn(process.stdout, 'write').mockImplementation((chunk, ...rest) => {
      logChunks.push(String(chunk));
      return origStdoutWrite(chunk, ...rest);
    });
    vi.spyOn(process.stderr, 'write').mockImplementation((chunk, ...rest) => {
      logChunks.push(String(chunk));
      return origStderrWrite(chunk, ...rest);
    });

    // 1. Admin login
    const loginRes = await request(app)
      .post('/api/admin/auth/login')
      .set('X-Real-IP', '198.51.102.1')
      .send({ email: adminEmail, password: adminPassword });
    expect(loginRes.status).toBe(200);
    const adminCookie = loginRes.headers['set-cookie']?.[0] || '';
    const adminJwt = adminCookie.split(';')[0].split('=')[1];

    // 2. OTP lookup + verify
    await request(app)
      .post('/api/pay/lookup')
      .set('X-Real-IP', '198.51.102.2')
      .send({ loanNumber: 'LOGPRIV01' });
    expect(capturedOtp).toMatch(/^\d{6}$/);

    const verifyRes = await request(app)
      .post('/api/pay/verify-otp')
      .set('X-Real-IP', '198.51.102.3')
      .send({ loanNumber: 'LOGPRIV01', otp: capturedOtp });
    expect(verifyRes.status).toBe(200);
    const payCookies = verifyRes.headers['set-cookie'];
    const payJwt = payCookies[0].split(';')[0].split('=')[1];

    // 3. Order creation
    const orderRes = await request(app)
      .post('/api/pay/create-order')
      .set('Cookie', payCookies)
      .set('X-Real-IP', '198.51.102.4')
      .send({});
    expect(orderRes.status).toBe(200);

    // 4. Signed webhook
    const webhookPayload = {
      event: 'payment.captured',
      payload: {
        payment: {
          entity: {
            id: 'pay_LogPriv001',
            order_id: 'order_LogTest001',
            amount: 593000,
            currency: 'INR',
            status: 'captured',
            method: 'upi',
            captured: true,
            created_at: 1797580000
          }
        }
      }
    };
    const signed = buildSignedWebhook(webhookPayload, { eventId: 'evt_log_priv_1' });
    const whRes = await request(app)
      .post('/api/webhooks/razorpay')
      .set('Content-Type', 'application/json')
      .set('X-Razorpay-Signature', signed.signature)
      .set('X-Razorpay-Event-Id', signed.eventId)
      .send(signed.rawBody);
    expect(whRes.status).toBe(200);
    expect((await Payment.findOne({ orderId: 'order_LogTest001' }).lean()).status).toBe('paid');

    const combinedLogs = logChunks.join('\n');
    expect(combinedLogs).not.toContain(capturedOtp);
    expect(combinedLogs).not.toContain(customerPhone);
    expect(combinedLogs).not.toContain(customerEmail);
    expect(combinedLogs).not.toContain(adminPassword);
    expect(combinedLogs).not.toContain(adminJwt);
    expect(combinedLogs).not.toContain(payJwt);
    expect(combinedLogs).not.toContain(signed.signature);
    expect(combinedLogs).not.toContain('pay_LogPriv001');
  });
});
