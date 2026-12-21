import { describe, it, expect, beforeAll, beforeEach, afterEach, afterAll, vi } from 'vitest';
import request from 'supertest';
import { Payment } from '../../../backend/src/models/Payment.js';
import { MonthlyEmi } from '../../../backend/src/models/MonthlyEmi.js';
import { Counter } from '../../../backend/src/models/Counter.js';
import { ActivityLog } from '../../../backend/src/models/ActivityLog.js';

const { sendReceiptMock } = vi.hoisted(() => ({
  sendReceiptMock: vi.fn(async () => ({ status: 'skipped', at: new Date('2026-12-18T06:00:00.000Z'), errorCode: null }))
}));

vi.mock('../../../backend/src/services/mailService.js', () => ({
  sendReceiptEmail: sendReceiptMock,
  isSmtpConfigured: () => false
}));

import { connectTestDb, clearTestDb, disconnectTestDb } from '../../helpers/db.js';
import { seedCustomer, seedEmi, seedPayment } from '../../helpers/seed.js';
import { buildSignedWebhook } from '../../helpers/webhookSigner.js';
import { getTestApp } from '../../helpers/appAgent.js';

function captureEventPayload(orderId, paymentId, amount, method = 'upi') {
  return {
    event: 'payment.captured',
    payload: {
      payment: {
        entity: {
          id: paymentId,
          order_id: orderId,
          amount,
          currency: 'INR',
          status: 'captured',
          method,
          captured: true,
          created_at: 1797580000
        }
      }
    }
  };
}

describe('Razorpay webhook verification, idempotency, review flags, and concurrency', () => {
  beforeAll(async () => {
    await connectTestDb();
  });

  beforeEach(async () => {
    await clearTestDb();
    sendReceiptMock.mockClear();
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-18T06:00:00.000Z'));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  afterAll(async () => {
    await disconnectTestDb();
  });

  it('rejects missing/bad signature and re-serialized body with altered whitespace (400)', async () => {
    const app = getTestApp();
    const cust = await seedCustomer({ loanNumber: 'WHBAD01' });
    const emi = await seedEmi({ customer: cust, month: '2026-12', status: 'failed' });
    await seedPayment({
      customer: cust,
      emiIds: [emi._id],
      orderId: 'order_WhBad01',
      breakdown: {
        emi: 534000,
        lateDays: 10,
        charges: 50000,
        gst: 9000,
        total: 593000,
        items: [{ emiId: emi._id, month: '2026-12', dueDate: emi.dueDate, emi: 534000, lateDays: 10, charges: 50000, gst: 9000, total: 593000 }]
      }
    });

    const payload = captureEventPayload('order_WhBad01', 'pay_WhBad01', 593000);
    const compactBody = JSON.stringify(payload);
    const prettyBody = JSON.stringify(payload, null, 2);
    const { signature } = buildSignedWebhook(payload, { rawOverride: compactBody });

    // Missing signature -> 400
    const missing = await request(app)
      .post('/api/webhooks/razorpay')
      .set('Content-Type', 'application/json')
      .send(compactBody);
    expect(missing.status).toBe(400);

    // Wrong signature -> 400
    const badSig = await request(app)
      .post('/api/webhooks/razorpay')
      .set('Content-Type', 'application/json')
      .set('X-Razorpay-Signature', 'a'.repeat(signature.length))
      .send(compactBody);
    expect(badSig.status).toBe(400);

    // Body with different whitespace than signed compactBody -> 400
    const whitespaceMismatch = await request(app)
      .post('/api/webhooks/razorpay')
      .set('Content-Type', 'application/json')
      .set('X-Razorpay-Signature', signature)
      .set('X-Razorpay-Event-Id', 'evt_ws_1')
      .send(prettyBody);
    expect(whitespaceMismatch.status).toBe(400);

    const p = await Payment.findOne({ orderId: 'order_WhBad01' }).lean();
    expect(p.status).toBe('created');
    expect(sendReceiptMock).not.toHaveBeenCalled();
  });

  it('confirms payment, marks EMIs paid, assigns receiptNo, handles duplicate event/payment IDs, unknown events, failed payments, and never downgrades paid', async () => {
    const app = getTestApp();
    const cust = await seedCustomer({ loanNumber: 'WHOK01' });
    const emi = await seedEmi({ customer: cust, month: '2026-12', status: 'failed' });
    await seedPayment({
      customer: cust,
      emiIds: [emi._id],
      orderId: 'order_WhOk01',
      breakdown: {
        emi: 534000,
        lateDays: 10,
        charges: 50000,
        gst: 9000,
        total: 593000,
        items: [{ emiId: emi._id, month: '2026-12', dueDate: emi.dueDate, emi: 534000, lateDays: 10, charges: 50000, gst: 9000, total: 593000 }]
      }
    });

    // Payment failure before success keeps order open and records reason
    const failPayload = {
      event: 'payment.failed',
      payload: {
        payment: {
          entity: {
            id: 'pay_FailAttempt1',
            order_id: 'order_WhOk01',
            amount: 593000,
            error_code: 'BAD_REQUEST_ERROR',
            error_description: 'Insufficient funds'
          }
        }
      }
    };
    const signedFail = buildSignedWebhook(failPayload, { eventId: 'evt_fail_1' });
    const failRes = await request(app)
      .post('/api/webhooks/razorpay')
      .set('Content-Type', 'application/json')
      .set('X-Razorpay-Signature', signedFail.signature)
      .set('X-Razorpay-Event-Id', signedFail.eventId)
      .send(signedFail.rawBody);
    expect(failRes.status).toBe(200);
    expect((await Payment.findOne({ orderId: 'order_WhOk01' }).lean()).lastFailureReason).toBe(
      'Insufficient funds'
    );

    // Unknown event -> 200
    const unknownSigned = buildSignedWebhook({ event: 'refund.processed', payload: {} }, { eventId: 'evt_unk_1' });
    const unkRes = await request(app)
      .post('/api/webhooks/razorpay')
      .set('Content-Type', 'application/json')
      .set('X-Razorpay-Signature', unknownSigned.signature)
      .set('X-Razorpay-Event-Id', unknownSigned.eventId)
      .send(unknownSigned.rawBody);
    expect(unkRes.status).toBe(200);

    // Valid payment.captured -> paid
    const cap = buildSignedWebhook(captureEventPayload('order_WhOk01', 'pay_WhOk01', 593000), {
      eventId: 'evt_cap_1'
    });
    const capRes = await request(app)
      .post('/api/webhooks/razorpay')
      .set('Content-Type', 'application/json')
      .set('X-Razorpay-Signature', cap.signature)
      .set('X-Razorpay-Event-Id', cap.eventId)
      .send(cap.rawBody);
    expect(capRes.status).toBe(200);

    const paidPayment = await Payment.findOne({ orderId: 'order_WhOk01' }).lean();
    expect(paidPayment.status).toBe('paid');
    expect(paidPayment.receiptNo).toBe('RCP-2026-000001');
    expect((await MonthlyEmi.findById(emi._id).lean()).status).toBe('paid');
    expect(sendReceiptMock).toHaveBeenCalledTimes(1);

    // Same eventId again -> 200, no extra email or log
    const dupEvent = await request(app)
      .post('/api/webhooks/razorpay')
      .set('Content-Type', 'application/json')
      .set('X-Razorpay-Signature', cap.signature)
      .set('X-Razorpay-Event-Id', cap.eventId)
      .send(cap.rawBody);
    expect(dupEvent.status).toBe(200);

    // Same paymentId with new eventId -> 200, no extra update
    const dupPay = buildSignedWebhook(captureEventPayload('order_WhOk01', 'pay_WhOk01', 593000), {
      eventId: 'evt_cap_2'
    });
    const dupPayRes = await request(app)
      .post('/api/webhooks/razorpay')
      .set('Content-Type', 'application/json')
      .set('X-Razorpay-Signature', dupPay.signature)
      .set('X-Razorpay-Event-Id', dupPay.eventId)
      .send(dupPay.rawBody);
    expect(dupPayRes.status).toBe(200);
    expect(await ActivityLog.countDocuments({ action: 'payment.confirmed' })).toBe(1);
    expect(sendReceiptMock).toHaveBeenCalledTimes(1);

    // Late payment.failed must never downgrade a paid Payment
    const lateFail = buildSignedWebhook(failPayload, { eventId: 'evt_fail_late' });
    const lateFailRes = await request(app)
      .post('/api/webhooks/razorpay')
      .set('Content-Type', 'application/json')
      .set('X-Razorpay-Signature', lateFail.signature)
      .set('X-Razorpay-Event-Id', lateFail.eventId)
      .send(lateFail.rawBody);
    expect(lateFailRes.status).toBe(200);
    expect((await Payment.findOne({ orderId: 'order_WhOk01' }).lean()).status).toBe('paid');
  });

  it('flags amount_mismatch and emi_already_paid properly without overwriting EMIs', async () => {
    const app = getTestApp();
    const c1 = await seedCustomer({ loanNumber: 'WHMISM01' });
    const emi1 = await seedEmi({ customer: c1, month: '2026-12', status: 'failed' });
    await seedPayment({
      customer: c1,
      emiIds: [emi1._id],
      orderId: 'order_Mism01',
      breakdown: {
        emi: 534000,
        lateDays: 10,
        charges: 50000,
        gst: 9000,
        total: 593000,
        items: [{ emiId: emi1._id, month: '2026-12', dueDate: emi1.dueDate, emi: 534000, lateDays: 10, charges: 50000, gst: 9000, total: 593000 }]
      }
    });

    const mism = buildSignedWebhook(captureEventPayload('order_Mism01', 'pay_Mism01', 500000), {
      eventId: 'evt_mism_1'
    });
    expect(
      (
        await request(app)
          .post('/api/webhooks/razorpay')
          .set('Content-Type', 'application/json')
          .set('X-Razorpay-Signature', mism.signature)
          .set('X-Razorpay-Event-Id', mism.eventId)
          .send(mism.rawBody)
      ).status
    ).toBe(200);
    expect((await Payment.findOne({ orderId: 'order_Mism01' }).lean()).reviewFlag).toBe(
      'amount_mismatch'
    );
    expect((await MonthlyEmi.findById(emi1._id).lean()).status).toBe('failed');

    // Already manually paid EMI -> emi_already_paid, leaves paidVia manual untouched
    const c2 = await seedCustomer({ loanNumber: 'WHALR01' });
    const emi2 = await seedEmi({
      customer: c2,
      month: '2026-12',
      status: 'paid',
      paidVia: 'manual',
      paidAt: new Date('2026-12-17T06:00:00.000Z')
    });
    await seedPayment({
      customer: c2,
      emiIds: [emi2._id],
      orderId: 'order_Alr01',
      breakdown: {
        emi: 534000,
        lateDays: 10,
        charges: 50000,
        gst: 9000,
        total: 593000,
        items: [{ emiId: emi2._id, month: '2026-12', dueDate: emi2.dueDate, emi: 534000, lateDays: 10, charges: 50000, gst: 9000, total: 593000 }]
      }
    });

    const alr = buildSignedWebhook(captureEventPayload('order_Alr01', 'pay_Alr01', 593000), {
      eventId: 'evt_alr_1'
    });
    expect(
      (
        await request(app)
          .post('/api/webhooks/razorpay')
          .set('Content-Type', 'application/json')
          .set('X-Razorpay-Signature', alr.signature)
          .set('X-Razorpay-Event-Id', alr.eventId)
          .send(alr.rawBody)
      ).status
    ).toBe(200);
    expect((await Payment.findOne({ orderId: 'order_Alr01' }).lean()).reviewFlag).toBe(
      'emi_already_paid'
    );
    expect((await MonthlyEmi.findById(emi2._id).lean()).paidVia).toBe('manual');
  });

  it('produces one receipt and one confirmation under concurrent duplicate webhooks, and sequential unique receipts under concurrent distinct webhooks across 5 runs (real DB)', async () => {
    const app = getTestApp();

    for (let run = 0; run < 5; run += 1) {
      await clearTestDb();
      sendReceiptMock.mockClear();

      // 1. Concurrent duplicate webhooks for the same order
      const cust = await seedCustomer({ loanNumber: `DUP${run}01` });
      const emi = await seedEmi({ customer: cust, month: '2026-12', status: 'failed' });
      await seedPayment({
        customer: cust,
        emiIds: [emi._id],
        orderId: `order_Dup${run}01`,
        breakdown: {
          emi: 534000,
          lateDays: 5,
          charges: 25000,
          gst: 4500,
          total: 563500,
          items: [{ emiId: emi._id, month: '2026-12', dueDate: emi.dueDate, emi: 534000, lateDays: 5, charges: 25000, gst: 4500, total: 563500 }]
        }
      });

      const dupResponses = await Promise.all(
        Array.from({ length: 5 }, (_, idx) => {
          const signed = buildSignedWebhook(
            captureEventPayload(`order_Dup${run}01`, `pay_Dup${run}01`, 563500),
            { eventId: `evt_dup_${run}_${idx}` }
          );
          return request(app)
            .post('/api/webhooks/razorpay')
            .set('Content-Type', 'application/json')
            .set('X-Razorpay-Signature', signed.signature)
            .set('X-Razorpay-Event-Id', signed.eventId)
            .send(signed.rawBody);
        })
      );
      for (const r of dupResponses) {
        expect(r.status).toBe(200);
      }
      expect(await ActivityLog.countDocuments({ action: 'payment.confirmed' })).toBe(1);

      // 2. Concurrent webhooks for 4 distinct customers -> unique sequential receiptNo values
      const distinctPayloads = [];
      for (let i = 0; i < 4; i += 1) {
        const dc = await seedCustomer({ loanNumber: `SEQ${run}0${i}` });
        const de = await seedEmi({ customer: dc, month: '2026-12', status: 'failed' });
        const orderId = `order_Seq${run}0${i}`;
        await seedPayment({
          customer: dc,
          emiIds: [de._id],
          orderId,
          breakdown: {
            emi: 534000,
            lateDays: 5,
            charges: 25000,
            gst: 4500,
            total: 563500,
            items: [{ emiId: de._id, month: '2026-12', dueDate: de.dueDate, emi: 534000, lateDays: 5, charges: 25000, gst: 4500, total: 563500 }]
          }
        });
        distinctPayloads.push(
          buildSignedWebhook(captureEventPayload(orderId, `pay_Seq${run}0${i}`, 563500), {
            eventId: `evt_seq_${run}_${i}`
          })
        );
      }

      const seqRes = await Promise.all(
        distinctPayloads.map((s) =>
          request(app)
            .post('/api/webhooks/razorpay')
            .set('Content-Type', 'application/json')
            .set('X-Razorpay-Signature', s.signature)
            .set('X-Razorpay-Event-Id', s.eventId)
            .send(s.rawBody)
        )
      );
      for (const r of seqRes) {
        expect(r.status).toBe(200);
      }

      const paidList = await Payment.find({ status: 'paid' }).sort({ receiptNo: 1 }).lean();
      expect(paidList.map((p) => p.receiptNo)).toEqual([
        'RCP-2026-000001',
        'RCP-2026-000002',
        'RCP-2026-000003',
        'RCP-2026-000004',
        'RCP-2026-000005'
      ]);
    }
  });

  it('retries on TransientTransactionError, rolls back first attempt completely, advances Counter seq by 1, and commits cleanly', async () => {
    const app = getTestApp();
    const cust = await seedCustomer({ loanNumber: 'RETRYOK1' });
    const emi = await seedEmi({ customer: cust, month: '2026-12', status: 'failed' });
    const payment = await seedPayment({
      customer: cust,
      emiIds: [emi._id],
      orderId: 'order_RetryOk1',
      breakdown: {
        emi: 534000,
        lateDays: 10,
        charges: 50000,
        gst: 9000,
        total: 593000,
        items: [{ emiId: emi._id, month: '2026-12', dueDate: emi.dueDate, emi: 534000, lateDays: 10, charges: 50000, gst: 9000, total: 593000 }]
      }
    });

    // Fail AFTER Counter.findOneAndUpdate and Payment.findOneAndUpdate ran in attempt 1
    // so attempt 1's writes must roll back cleanly before attempt 2 succeeds.
    const origFind = MonthlyEmi.find.bind(MonthlyEmi);
    let failCount = 0;
    const findSpy = vi.spyOn(MonthlyEmi, 'find').mockImplementation((...args) => {
      if (failCount === 0) {
        failCount += 1;
        return {
          session() {
            const transientErr = new Error('Simulated WriteConflict on attempt 1');
            transientErr.code = 112;
            transientErr.errorLabels = ['TransientTransactionError'];
            return Promise.reject(transientErr);
          }
        };
      }
      return origFind(...args);
    });

    const signed = buildSignedWebhook(captureEventPayload('order_RetryOk1', 'pay_RetryOk1', 593000), {
      eventId: 'evt_retry_ok_1'
    });
    const res = await request(app)
      .post('/api/webhooks/razorpay')
      .set('Content-Type', 'application/json')
      .set('X-Razorpay-Signature', signed.signature)
      .set('X-Razorpay-Event-Id', signed.eventId)
      .send(signed.rawBody);

    findSpy.mockRestore();

    expect(res.status).toBe(200);
    const counter = await Counter.findOne({ key: 'receipt-2026' }).lean();
    expect(counter.seq).toBe(1);

    const savedPayment = await Payment.findById(payment._id).lean();
    expect(savedPayment.status).toBe('paid');
    expect(savedPayment.receiptNo).toBe('RCP-2026-000001');
    expect(savedPayment.webhookEventIds).toEqual(['evt_retry_ok_1']);
    expect(await ActivityLog.countDocuments({ action: 'payment.confirmed' })).toBe(1);
    expect(sendReceiptMock).toHaveBeenCalledTimes(1);
  });

  it('does NOT retry non-transient errors (called once) and leaves zero partial writes with 500', async () => {
    const app = getTestApp();
    const cust = await seedCustomer({ loanNumber: 'NONTRANS1' });
    const emi = await seedEmi({ customer: cust, month: '2026-12', status: 'failed' });
    const payment = await seedPayment({
      customer: cust,
      emiIds: [emi._id],
      orderId: 'order_NonTrans1',
      breakdown: {
        emi: 534000,
        lateDays: 10,
        charges: 50000,
        gst: 9000,
        total: 593000,
        items: [{ emiId: emi._id, month: '2026-12', dueDate: emi.dueDate, emi: 534000, lateDays: 10, charges: 50000, gst: 9000, total: 593000 }]
      }
    });

    const nonTransient = new Error('Non-transient validation error');
    nonTransient.name = 'ValidationError';
    const spy = vi.spyOn(MonthlyEmi, 'find').mockImplementation(() => ({
      session() {
        return Promise.reject(nonTransient);
      }
    }));

    const signed = buildSignedWebhook(captureEventPayload('order_NonTrans1', 'pay_NonTrans1', 593000), {
      eventId: 'evt_nontrans_1'
    });
    const res = await request(app)
      .post('/api/webhooks/razorpay')
      .set('Content-Type', 'application/json')
      .set('X-Razorpay-Signature', signed.signature)
      .set('X-Razorpay-Event-Id', signed.eventId)
      .send(signed.rawBody);

    expect(spy).toHaveBeenCalledTimes(1);
    spy.mockRestore();

    expect(res.status).toBe(500);
    expect((await Payment.findById(payment._id).lean()).status).toBe('created');
    expect((await MonthlyEmi.findById(emi._id).lean()).status).toBe('failed');
    expect(await Counter.countDocuments()).toBe(0);
    expect(await ActivityLog.countDocuments({ action: 'payment.confirmed' })).toBe(0);
  });

  it('exhausts all 5 transient retries, returns 500, and rolls back every write', async () => {
    const app = getTestApp();
    const cust = await seedCustomer({ loanNumber: 'EXHAUST1' });
    const emi = await seedEmi({ customer: cust, month: '2026-12', status: 'failed' });
    const payment = await seedPayment({
      customer: cust,
      emiIds: [emi._id],
      orderId: 'order_Exhaust1',
      breakdown: {
        emi: 534000,
        lateDays: 10,
        charges: 50000,
        gst: 9000,
        total: 593000,
        items: [{ emiId: emi._id, month: '2026-12', dueDate: emi.dueDate, emi: 534000, lateDays: 10, charges: 50000, gst: 9000, total: 593000 }]
      }
    });

    const spy = vi.spyOn(MonthlyEmi, 'find').mockImplementation(() => ({
      session() {
        const err = new Error('Persistent WriteConflict');
        err.code = 112;
        err.errorLabels = ['TransientTransactionError'];
        return Promise.reject(err);
      }
    }));

    const signed = buildSignedWebhook(captureEventPayload('order_Exhaust1', 'pay_Exhaust1', 593000), {
      eventId: 'evt_exhaust_1'
    });
    const res = await request(app)
      .post('/api/webhooks/razorpay')
      .set('Content-Type', 'application/json')
      .set('X-Razorpay-Signature', signed.signature)
      .set('X-Razorpay-Event-Id', signed.eventId)
      .send(signed.rawBody);

    expect(spy).toHaveBeenCalledTimes(5);
    spy.mockRestore();

    expect(res.status).toBe(500);
    const untouchedPayment = await Payment.findById(payment._id).lean();
    expect(untouchedPayment.status).toBe('created');
    expect(untouchedPayment.webhookEventIds).toEqual([]);
    expect((await MonthlyEmi.findById(emi._id).lean()).status).toBe('failed');
    expect(await Counter.countDocuments()).toBe(0);
    expect(await ActivityLog.countDocuments({ action: 'payment.confirmed' })).toBe(0);
  });
});
