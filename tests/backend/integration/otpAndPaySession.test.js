import { describe, it, expect, beforeAll, beforeEach, afterEach, afterAll, vi } from 'vitest';
import request from 'supertest';
import { OtpSession } from '../../../backend/src/models/OtpSession.js';
import { Payment } from '../../../backend/src/models/Payment.js';

const { sendMock } = vi.hoisted(() => ({
  sendMock: vi.fn(async () => ({ ok: true, providerMessageId: 'mock_msg_1' }))
}));

vi.mock('../../../backend/src/services/messaging/index.js', () => ({
  sendMessage: sendMock
}));

import { connectTestDb, clearTestDb, disconnectTestDb } from '../../helpers/db.js';
import { seedChargeSettings, seedCustomer, seedEmi } from '../../helpers/seed.js';
import { getTestApp, createAdminAgent } from '../../helpers/appAgent.js';
import { seedAdmin } from '../../helpers/seed.js';

describe('OTP lookup, verification, rate limits, pay_session, and summary parity', () => {
  beforeAll(async () => {
    await connectTestDb();
  });

  beforeEach(async () => {
    await clearTestDb();
    sendMock.mockClear();
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-18T06:00:00.000Z'));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  afterAll(async () => {
    await disconnectTestDb();
  });

  it('rejects unknown, inactive, and no-failed-EMI loans before sending OTP, and sends OTP only for eligible loans', async () => {
    const app = getTestApp();
    const eligible = await seedCustomer({ loanNumber: 'ELIG001', phone: '9876500001' });
    await seedEmi({ customer: eligible, month: '2026-12', status: 'failed' });

    const noFailed = await seedCustomer({ loanNumber: 'NOFAIL1', phone: '9876500002' });
    await seedEmi({ customer: noFailed, month: '2026-12', status: 'pending' });

    const inactive = await seedCustomer({
      loanNumber: 'INACT01',
      phone: '9876500003',
      isActive: false
    });
    await seedEmi({ customer: inactive, month: '2026-12', status: 'failed' });

    const res1 = await request(app)
      .post('/api/pay/lookup')
      .set('X-Real-IP', '198.51.100.51')
      .send({ loanNumber: 'ELIG001' });
    const res2 = await request(app)
      .post('/api/pay/lookup')
      .set('X-Real-IP', '198.51.100.52')
      .send({ loanNumber: 'NOFAIL1' });
    const res3 = await request(app)
      .post('/api/pay/lookup')
      .set('X-Real-IP', '198.51.100.53')
      .send({ loanNumber: 'INACT01' });
    const res4 = await request(app)
      .post('/api/pay/lookup')
      .set('X-Real-IP', '198.51.100.54')
      .send({ loanNumber: 'UNKNOWN9' });

    expect(res1.status).toBe(200);
    expect(res2.status).toBe(400);
    expect(res2.body.error.code).toBe('NO_OVERDUE_EMI');
    expect(res3.status).toBe(404);
    expect(res3.body.error.code).toBe('LOAN_NOT_FOUND');
    expect(res3.body.error.message).toBe('Invalid or incorrect loan number.');
    expect(res4.status).toBe(404);
    expect(res4.body.error.code).toBe('LOAN_NOT_FOUND');
    expect(res4.body.error.message).toBe('Invalid or incorrect loan number.');

    expect(sendMock).toHaveBeenCalledTimes(1);
    expect(sendMock).toHaveBeenCalledWith(
      expect.objectContaining({
        to: '9876500001',
        templateKey: 'otp',
        variables: expect.objectContaining({ otp: expect.stringMatching(/^\d{6}$/) })
      })
    );
  });

  it('locks OTP after 5 wrong attempts, rejects expired OTPs, enforces single-use, and handles resend cooldown & cap', async () => {
    const app = getTestApp();
    // Resend cooldown test on an active session (before 5 wrong attempts invalidate it)
    const cooldownCust = await seedCustomer({ loanNumber: 'OTPCD01', phone: '9876500010' });
    await seedEmi({ customer: cooldownCust, month: '2026-12', status: 'failed' });

    await request(app)
      .post('/api/pay/lookup')
      .set('X-Real-IP', '198.51.100.59')
      .send({ loanNumber: 'OTPCD01' });
    expect(sendMock).toHaveBeenCalledTimes(1);

    // Resend within 60s cooldown returns 200 without sending a new OTP
    const resendEarly = await request(app)
      .post('/api/pay/resend-otp')
      .set('X-Real-IP', '198.51.100.67')
      .send({ loanNumber: 'OTPCD01' });
    expect(resendEarly.status).toBe(200);
    expect(sendMock).toHaveBeenCalledTimes(1);

    // Advance 61s -> resend sends a fresh OTP
    vi.setSystemTime(new Date('2026-12-18T06:01:01.000Z'));
    await request(app)
      .post('/api/pay/resend-otp')
      .set('X-Real-IP', '198.51.100.68')
      .send({ loanNumber: 'OTPCD01' });
    expect(sendMock).toHaveBeenCalledTimes(2);
    const freshOtp = sendMock.mock.calls[1][0].variables.otp;

    // Advance 6m -> OTP expires
    vi.setSystemTime(new Date('2026-12-18T06:07:05.000Z'));
    const expiredRes = await request(app)
      .post('/api/pay/verify-otp')
      .set('X-Real-IP', '198.51.100.69')
      .send({ loanNumber: 'OTPCD01', otp: freshOtp });
    expect(expiredRes.status).toBe(400);

    // 5 wrong attempts lock active session on OTPLN01
    const cust = await seedCustomer({ loanNumber: 'OTPLN01', phone: '9876500011' });
    await seedEmi({ customer: cust, month: '2026-12', status: 'failed' });

    await request(app)
      .post('/api/pay/lookup')
      .set('X-Real-IP', '198.51.100.60')
      .send({ loanNumber: 'OTPLN01' });

    expect(sendMock).toHaveBeenCalledTimes(3);
    const otp = sendMock.mock.calls[2][0].variables.otp;
    const wrongOtp = otp === '000000' ? '111111' : '000000';

    for (let i = 0; i < 5; i += 1) {
      const bad = await request(app)
        .post('/api/pay/verify-otp')
        .set('X-Real-IP', `198.51.100.${61 + i}`)
        .send({ loanNumber: 'OTPLN01', otp: wrongOtp });
      expect(bad.status).toBe(400);
    }

    // Even the real OTP is now rejected because 5 attempts invalidated the session
    const lockedOut = await request(app)
      .post('/api/pay/verify-otp')
      .set('X-Real-IP', '198.51.100.66')
      .send({ loanNumber: 'OTPLN01', otp });
    expect(lockedOut.status).toBe(400);

    // Valid OTP verification works once and sets pay_session cookie
    const cust2 = await seedCustomer({ loanNumber: 'OTPLN02', phone: '9876500012' });
    await seedEmi({ customer: cust2, month: '2026-12', status: 'failed' });
    await request(app)
      .post('/api/pay/lookup')
      .set('X-Real-IP', '198.51.100.70')
      .send({ loanNumber: 'OTPLN02' });
    expect(sendMock).toHaveBeenCalledTimes(4);
    const otp2 = sendMock.mock.calls[3][0].variables.otp;

    const verifyOk = await request(app)
      .post('/api/pay/verify-otp')
      .set('X-Real-IP', '198.51.100.71')
      .send({ loanNumber: 'OTPLN02', otp: otp2 });
    expect(verifyOk.status).toBe(200);

    const payCookie = verifyOk.headers['set-cookie']?.find((c) =>
      c.startsWith('pay_session=')
    );
    expect(payCookie).toBeTruthy();
    expect(payCookie).toMatch(/HttpOnly/i);
    expect(payCookie).toMatch(/SameSite=Strict/i);
    expect(payCookie).toMatch(/Path=\/api\/pay;/);

    // Reusing same verified OTP must fail
    const reuse = await request(app)
      .post('/api/pay/verify-otp')
      .set('X-Real-IP', '198.51.100.72')
      .send({ loanNumber: 'OTPLN02', otp: otp2 });
    expect(reuse.status).toBe(400);
  });

  it('enforces hourly resend cap (3/hr -> 429 Retry-After even on unknown loans) and matches summary totals with admin breakdown', async () => {
    const app = getTestApp();
    const sa = await seedAdmin({ email: 'sum-sa@example.test', role: 'superadmin' });
    await seedChargeSettings({ mode: 'per_day', amount: 5000, graceDays: 3, maxCap: 50000, gstPercent: 18 });

    const cust = await seedCustomer({ loanNumber: 'SUMLN01', phone: '9876500022', emiAmount: 534000 });
    await seedEmi({
      customer: cust,
      month: '2026-11',
      dueDate: new Date('2026-11-05T00:00:00.000Z'),
      status: 'failed'
    });

    // Rate limit 429 on 4th resend within an hour even for unknown loans
    for (let i = 0; i < 3; i += 1) {
      const res = await request(app)
        .post('/api/pay/resend-otp')
        .set('X-Real-IP', '198.51.100.80')
        .send({ loanNumber: 'NONEXIST1' });
      expect(res.status).toBe(404);
    }
    const limited = await request(app)
      .post('/api/pay/resend-otp')
      .set('X-Real-IP', '198.51.100.80')
      .send({ loanNumber: 'NONEXIST1' });
    expect(limited.status).toBe(429);
    expect(limited.headers['retry-after']).toBeTruthy();

    // Verify OTP and compare /pay/summary against /admin/customers/:id/breakdown
    await request(app)
      .post('/api/pay/lookup')
      .set('X-Real-IP', '198.51.100.81')
      .send({ loanNumber: 'SUMLN01' });
    const otp = sendMock.mock.calls.at(-1)[0].variables.otp;

    const verify = await request(app)
      .post('/api/pay/verify-otp')
      .set('X-Real-IP', '198.51.100.82')
      .send({ loanNumber: 'SUMLN01', otp });
    const payCookies = verify.headers['set-cookie'];

    const paySummary = await request(app)
      .get('/api/pay/summary')
      .set('Cookie', payCookies);
    expect(paySummary.status).toBe(200);

    const { cookieHeader } = createAdminAgent(sa);
    const adminBreakdown = await request(app)
      .get(`/api/admin/customers/${cust._id}/breakdown`)
      .set('Cookie', cookieHeader);
    expect(adminBreakdown.status).toBe(200);

    expect(paySummary.body.data.totals).toEqual(adminBreakdown.body.data.totals);
    expect(paySummary.body.data.totals.total).toBe(593000);
  });

  it('allows a customer with no remaining failed EMIs to log in via OTP to view and download paid receipts, while still blocking create-order', async () => {
    const app = getTestApp();
    const cust = await seedCustomer({ loanNumber: 'PAIDRCP1', phone: '9876500099' });
    const paidEmi = await seedEmi({
      customer: cust,
      month: '2026-12',
      dueDate: new Date('2026-12-05T00:00:00.000Z'),
      status: 'paid',
      paidVia: 'razorpay',
      paidAt: new Date('2026-12-18T05:30:00.000Z')
    });

    await Payment.create({
      customerId: cust._id,
      loanNumber: cust.loanNumber,
      orderId: 'order_PaidRcp01',
      paymentId: 'pay_PaidRcp01',
      receiptNo: 'RCP-2026-000777',
      emiIds: [paidEmi._id],
      currency: 'INR',
      status: 'paid',
      method: 'upi',
      paidAt: new Date('2026-12-18T05:30:00.000Z'),
      breakdown: {
        emi: 534000,
        lateDays: 0,
        charges: 0,
        gst: 0,
        total: 534000,
        items: [
          {
            emiId: paidEmi._id,
            month: '2026-12',
            dueDate: '2026-12-05',
            emi: 534000,
            lateDays: 0,
            charges: 0,
            gst: 0,
            total: 534000
          }
        ]
      }
    });

    const lookup = await request(app)
      .post('/api/pay/lookup')
      .set('X-Real-IP', '198.51.100.90')
      .send({ loanNumber: 'PAIDRCP1' });
    expect(lookup.status).toBe(200);
    expect(sendMock).toHaveBeenCalledTimes(1);
    const otp = sendMock.mock.calls[0][0].variables.otp;

    const verify = await request(app)
      .post('/api/pay/verify-otp')
      .set('X-Real-IP', '198.51.100.91')
      .send({ loanNumber: 'PAIDRCP1', otp });
    expect(verify.status).toBe(200);
    const payCookies = verify.headers['set-cookie'];

    const summaryRes = await request(app)
      .get('/api/pay/summary')
      .set('Cookie', payCookies);
    expect(summaryRes.status).toBe(200);
    expect(summaryRes.body.data.items).toEqual([]);
    expect(summaryRes.body.data.totals.total).toBe(0);
    expect(summaryRes.body.data.paidPayments).toHaveLength(1);
    expect(summaryRes.body.data.paidPayments[0]).toMatchObject({
      paymentId: 'pay_PaidRcp01',
      receiptNo: 'RCP-2026-000777',
      amount: 534000,
      months: ['2026-12']
    });

    const orderAttempt = await request(app)
      .post('/api/pay/create-order')
      .set('Cookie', payCookies)
      .send({});
    expect(orderAttempt.status).toBe(400);
    expect(orderAttempt.body.error.code).toBe('NOT_ELIGIBLE');

    const receiptRes = await request(app)
      .get('/api/pay/receipt/pay_PaidRcp01')
      .set('Cookie', payCookies)
      .buffer(true)
      .parse((res, cb) => {
        const chunks = [];
        res.on('data', (c) => chunks.push(c));
        res.on('end', () => cb(null, Buffer.concat(chunks)));
      });
    expect(receiptRes.status).toBe(200);
    expect(receiptRes.headers['content-type']).toMatch(/application\/pdf/);
    expect(receiptRes.body.subarray(0, 5).toString('latin1')).toBe('%PDF-');
  });
});
