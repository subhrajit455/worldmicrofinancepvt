import { describe, it, expect, beforeAll, beforeEach, afterEach, afterAll, vi } from 'vitest';
import request from 'supertest';
import { Payment } from '../../../backend/src/models/Payment.js';
import { ChargeSettings } from '../../../backend/src/models/ChargeSettings.js';

const { ordersCreateMock } = vi.hoisted(() => ({
  ordersCreateMock: vi.fn()
}));

vi.mock('../../../backend/src/config/razorpay.js', () => ({
  razorpay: {
    orders: {
      create: ordersCreateMock
    }
  }
}));

import { connectTestDb, clearTestDb, disconnectTestDb } from '../../helpers/db.js';
import { seedChargeSettings, seedCustomer, seedEmi } from '../../helpers/seed.js';
import { getTestApp, createPayAgent } from '../../helpers/appAgent.js';

describe('payment orders, reuse, stale expiry, concurrency, and failures', () => {
  beforeAll(async () => {
    await connectTestDb();
  });

  beforeEach(async () => {
    await clearTestDb();
    let seq = 1;
    ordersCreateMock.mockReset();
    ordersCreateMock.mockImplementation(async ({ amount, currency, receipt }) => {
      const id = `order_Mock${String(seq++).padStart(4, '0')}`;
      return { id, amount, currency, receipt };
    });
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-18T06:00:00.000Z'));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  afterAll(async () => {
    await disconnectTestDb();
  });

  it('reuses open order with matching total, expires stale order on amount change, returns 409 AMOUNT_CHANGED, rejects client amount, and maps Razorpay errors to 502 ORDER_FAILED', async () => {
    const app = getTestApp();
    await seedChargeSettings({ mode: 'per_day', amount: 5000, graceDays: 3, maxCap: 50000, gstPercent: 18 });
    const cust = await seedCustomer({ loanNumber: 'ORDLN01', emiAmount: 534000 });
    await seedEmi({
      customer: cust,
      month: '2026-11',
      dueDate: new Date('2026-11-05T00:00:00.000Z'),
      status: 'failed'
    });
    const { cookieHeader } = createPayAgent(cust, '198.51.100.90');

    // Client attempting to supply custom amount field is rejected
    const injectAmount = await request(app)
      .post('/api/pay/create-order')
      .set('Cookie', cookieHeader)
      .set('X-Real-IP', '198.51.100.90')
      .send({ amount: 100 });
    expect(injectAmount.status).toBe(400);

    // Changed expectedTotal returns 409 AMOUNT_CHANGED without calling Razorpay
    const changed = await request(app)
      .post('/api/pay/create-order')
      .set('Cookie', cookieHeader)
      .set('X-Real-IP', '198.51.100.90')
      .send({ expectedTotal: 534000 });
    expect(changed.status).toBe(409);
    expect(changed.body.error.code).toBe('AMOUNT_CHANGED');
    expect(ordersCreateMock).toHaveBeenCalledTimes(0);

    // Valid order creation calls Razorpay once with server-computed total (593000)
    const first = await request(app)
      .post('/api/pay/create-order')
      .set('Cookie', cookieHeader)
      .set('X-Real-IP', '198.51.100.90')
      .send({ expectedTotal: 593000 });
    expect(first.status).toBe(200);
    expect(first.body.data.amount).toBe(593000);
    expect(ordersCreateMock).toHaveBeenCalledTimes(1);
    expect(ordersCreateMock).toHaveBeenCalledWith(
      expect.objectContaining({ amount: 593000, currency: 'INR' })
    );

    // Reuses existing open order without calling Razorpay again
    const reused = await request(app)
      .post('/api/pay/create-order')
      .set('Cookie', cookieHeader)
      .set('X-Real-IP', '198.51.100.90')
      .send({});
    expect(reused.status).toBe(200);
    expect(reused.body.data.orderId).toBe(first.body.data.orderId);
    expect(ordersCreateMock).toHaveBeenCalledTimes(1);

    // Change ChargeSettings -> next create-order expires the old order and creates a new one
    await ChargeSettings.updateOne({ key: 'default' }, { $set: { gstPercent: 0 } });
    const replaced = await request(app)
      .post('/api/pay/create-order')
      .set('Cookie', cookieHeader)
      .set('X-Real-IP', '198.51.100.90')
      .send({ expectedTotal: 584000 });
    expect(replaced.status).toBe(200);
    expect(replaced.body.data.amount).toBe(584000);
    expect(replaced.body.data.orderId).not.toBe(first.body.data.orderId);
    expect(ordersCreateMock).toHaveBeenCalledTimes(2);

    const oldOrder = await Payment.findOne({ orderId: first.body.data.orderId }).lean();
    expect(oldOrder.status).toBe('expired');

    // Razorpay API failure -> 502 ORDER_FAILED
    await ChargeSettings.updateOne({ key: 'default' }, { $set: { amount: 0 } });
    ordersCreateMock.mockRejectedValueOnce(new Error('Razorpay down'));
    const failed = await request(app)
      .post('/api/pay/create-order')
      .set('Cookie', cookieHeader)
      .set('X-Real-IP', '198.51.100.90')
      .send({});
    expect(failed.status).toBe(502);
    expect(failed.body.error.code).toBe('ORDER_FAILED');
  });

  it('leaves at most one open created order under 20 parallel create-order calls across 5 runs (real DB)', async () => {
    const app = getTestApp();

    for (let run = 0; run < 5; run += 1) {
      await clearTestDb();
      await seedChargeSettings({ mode: 'per_day', amount: 5000, graceDays: 3, maxCap: 50000, gstPercent: 18 });
      const cust = await seedCustomer({ loanNumber: `PAR${run}001`, emiAmount: 534000 });
      await seedEmi({
        customer: cust,
        month: '2026-11',
        dueDate: new Date('2026-11-05T00:00:00.000Z'),
        status: 'failed'
      });
      const { cookieHeader } = createPayAgent(cust, `198.51.101.${10 + run}`);

      const responses = await Promise.all(
        Array.from({ length: 20 }, () =>
          request(app)
            .post('/api/pay/create-order')
            .set('Cookie', cookieHeader)
            .set('X-Real-IP', `198.51.101.${10 + run}`)
            .send({})
        )
      );

      const okResponses = responses.filter((r) => r.status === 200);
      expect(okResponses.length).toBeGreaterThanOrEqual(1);

      const openOrders = await Payment.find({
        customerId: cust._id,
        status: 'created'
      }).lean();
      expect(openOrders).toHaveLength(1);
    }
  });
});
