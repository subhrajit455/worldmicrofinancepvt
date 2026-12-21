import { describe, it, expect, beforeAll, beforeEach, afterEach, afterAll, vi } from 'vitest';
import request from 'supertest';
import { ActivityLog } from '../../../backend/src/models/ActivityLog.js';
import { MonthlyEmi } from '../../../backend/src/models/MonthlyEmi.js';
import { computeBreakdown } from '../../../backend/src/services/chargeCalculator.js';
import { connectTestDb, clearTestDb, disconnectTestDb } from '../../helpers/db.js';
import { seedAdmin, seedChargeSettings, seedCustomer, seedEmi } from '../../helpers/seed.js';
import { getTestApp, createAdminAgent } from '../../helpers/appAgent.js';

describe('charges settings, adjustments, and preview', () => {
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

  it('allows only SuperAdmin to update ChargeSettings, logs before and after, and matches preview with computeBreakdown', async () => {
    const app = getTestApp();
    const sa = await seedAdmin({ email: 'chg-sa@example.test', role: 'superadmin' });
    const staff = await seedAdmin({ email: 'chg-staff@example.test', role: 'staff' });
    await seedChargeSettings({ mode: 'per_day', amount: 0, graceDays: 0, maxCap: 0, gstPercent: 0 });

    const saAgent = createAdminAgent(sa);
    const staffAgent = createAdminAgent(staff);

    const staffPut = await request(app)
      .put('/api/admin/charges/settings')
      .set('Cookie', staffAgent.cookieHeader)
      .send({ mode: 'per_day', amount: 5000, graceDays: 3, maxCap: 50000, gstPercent: 18 });
    expect(staffPut.status).toBe(403);

    const saPut = await request(app)
      .put('/api/admin/charges/settings')
      .set('Cookie', saAgent.cookieHeader)
      .send({ mode: 'per_day', amount: 5000, graceDays: 3, maxCap: 50000, gstPercent: 18 });
    expect(saPut.status).toBe(200);

    const log = await ActivityLog.findOne({ action: 'charge.settings_update' }).lean();
    expect(log).toBeTruthy();
    expect(log.before.amount).toBe(0);
    expect(log.after.amount).toBe(5000);

    const draftSettings = { mode: 'per_day', amount: 5000, graceDays: 3, maxCap: 50000, gstPercent: 18 };
    const previewRes = await request(app)
      .post('/api/admin/charges/preview')
      .set('Cookie', saAgent.cookieHeader)
      .send({
        settings: draftSettings,
        emiAmount: 534000,
        lateDays: 40,
        adjustment: { type: 'waive', amount: 30000 }
      });
    expect(previewRes.status).toBe(200);
    expect(previewRes.body.data).toEqual(
      computeBreakdown({
        emi: 534000,
        lateDays: 40,
        settings: draftSettings,
        adjustment: { type: 'waive', amount: 30000 }
      })
    );
  });

  it('replaces previous adjustment on pending/failed EMIs and rejects adjusting paid EMIs', async () => {
    const app = getTestApp();
    const staff = await seedAdmin({ email: 'adj-staff@example.test', role: 'staff' });
    const staffAgent = createAdminAgent(staff);

    const cust = await seedCustomer({ loanNumber: 'ADJLN01' });
    const failedEmi = await seedEmi({ customer: cust, month: '2026-11', status: 'failed' });
    const paidEmi = await seedEmi({
      customer: cust,
      month: '2026-12',
      status: 'paid',
      paidVia: 'manual'
    });

    const adj1 = await request(app)
      .post('/api/admin/charges/adjust')
      .set('Cookie', staffAgent.cookieHeader)
      .send({ emiId: String(failedEmi._id), type: 'waive', amount: 10000, reason: 'First waiver' });
    expect(adj1.status).toBe(200);

    const adj2 = await request(app)
      .post('/api/admin/charges/adjust')
      .set('Cookie', staffAgent.cookieHeader)
      .send({ emiId: String(failedEmi._id), type: 'add', amount: 15000, reason: 'Second adjustment' });
    expect(adj2.status).toBe(200);

    const updated = await MonthlyEmi.findById(failedEmi._id).lean();
    expect(updated.adjustment.type).toBe('add');
    expect(updated.adjustment.amount).toBe(15000);

    const paidAdj = await request(app)
      .post('/api/admin/charges/adjust')
      .set('Cookie', staffAgent.cookieHeader)
      .send({ emiId: String(paidEmi._id), type: 'waive_all', reason: 'Should fail on paid' });
    expect(paidAdj.status).toBe(400);
    expect(paidAdj.body.error.code).toBe('PAID_LOCKED');
  });
});
