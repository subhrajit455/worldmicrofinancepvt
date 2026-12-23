import { describe, it, expect, beforeAll, beforeEach, afterEach, afterAll, vi } from 'vitest';
import request from 'supertest';
import { MonthlyEmi } from '../../../backend/src/models/MonthlyEmi.js';
import { connectTestDb, clearTestDb, disconnectTestDb } from '../../helpers/db.js';
import { seedAdmin, seedCustomer, seedEmi } from '../../helpers/seed.js';
import { getTestApp, createAdminAgent } from '../../helpers/appAgent.js';

describe('EMI tracking, status transitions, concurrency, and awaiting-update', () => {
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

  it('generates monthly rows idempotently and refuses future months', async () => {
    const app = getTestApp();
    const sa = await seedAdmin({ email: 'emi-sa@example.test', role: 'superadmin' });
    const { cookieHeader } = createAdminAgent(sa);

    await seedCustomer({
      loanNumber: 'EMIGEN01',
      loanStartDate: new Date('2026-01-05T00:00:00.000Z'),
      durationMonths: 12,
      emiDueDay: 5,
      isActive: true
    });
    await seedCustomer({
      loanNumber: 'EMIGEN02',
      loanStartDate: new Date('2026-01-05T00:00:00.000Z'),
      durationMonths: 12,
      emiDueDay: 5,
      isActive: false
    });

    const first = await request(app)
      .post('/api/admin/emis/generate')
      .set('Cookie', cookieHeader)
      .send({ month: '2026-12' });
    expect(first.status).toBe(200);
    expect(first.body.data).toEqual({ month: '2026-12', created: 1, existing: 0 });

    const second = await request(app)
      .post('/api/admin/emis/generate')
      .set('Cookie', cookieHeader)
      .send({ month: '2026-12' });
    expect(second.status).toBe(200);
    expect(second.body.data).toEqual({ month: '2026-12', created: 0, existing: 1 });

    const future = await request(app)
      .post('/api/admin/emis/generate')
      .set('Cookie', cookieHeader)
      .send({ month: '2027-01' });
    expect(future.status).toBe(400);
  });

  it('allows optional reason on EMI status changes, enforces PAID_LOCKED for staff on Razorpay EMIs, same-status 400, and superadmin override', async () => {
    const app = getTestApp();
    const sa = await seedAdmin({ email: 'lock-sa@example.test', role: 'superadmin' });
    const staff = await seedAdmin({ email: 'lock-staff@example.test', role: 'staff' });
    const saAgent = createAdminAgent(sa);
    const staffAgent = createAdminAgent(staff);

    const cust = await seedCustomer({ loanNumber: 'LOCKLN01' });
    const pendingEmi = await seedEmi({ customer: cust, month: '2026-11', status: 'pending' });
    const rzpPaidEmi = await seedEmi({
      customer: cust,
      month: '2026-12',
      status: 'paid',
      paidVia: 'razorpay',
      paidAt: new Date('2026-12-10T06:00:00.000Z')
    });

    // Same status rejected
    const sameStatus = await request(app)
      .put(`/api/admin/emis/${pendingEmi._id}/status`)
      .set('Cookie', staffAgent.cookieHeader)
      .send({ status: 'pending' });
    expect(sameStatus.status).toBe(400);

    // Manual paid without reason succeeds
    const manualPaidNoReason = await request(app)
      .put(`/api/admin/emis/${pendingEmi._id}/status`)
      .set('Cookie', staffAgent.cookieHeader)
      .send({ status: 'paid' });
    expect(manualPaidNoReason.status).toBe(200);
    expect(manualPaidNoReason.body.data.status).toBe('paid');

    // Moving away from paid without reason succeeds
    const leavePaidNoReason = await request(app)
      .put(`/api/admin/emis/${pendingEmi._id}/status`)
      .set('Cookie', staffAgent.cookieHeader)
      .send({ status: 'failed' });
    expect(leavePaidNoReason.status).toBe(200);
    expect(leavePaidNoReason.body.data.status).toBe('failed');

    // Manual paid with reason also succeeds
    const manualPaid = await request(app)
      .put(`/api/admin/emis/${pendingEmi._id}/status`)
      .set('Cookie', staffAgent.cookieHeader)
      .send({ status: 'paid', reason: 'Collected cash at branch' });
    expect(manualPaid.status).toBe(200);

    // Staff cannot override Razorpay-paid EMI -> 403 PAID_LOCKED
    const staffRzp = await request(app)
      .put(`/api/admin/emis/${rzpPaidEmi._id}/status`)
      .set('Cookie', staffAgent.cookieHeader)
      .send({ status: 'failed', reason: 'Staff override attempt' });
    expect(staffRzp.status).toBe(403);
    expect(staffRzp.body.error.code).toBe('PAID_LOCKED');

    // SuperAdmin can override with optional reason
    const saRzp = await request(app)
      .put(`/api/admin/emis/${rzpPaidEmi._id}/status`)
      .set('Cookie', saAgent.cookieHeader)
      .send({ status: 'failed', reason: 'Chargeback reversal verified' });
    expect(saRzp.status).toBe(200);
    expect(saRzp.body.data.status).toBe('failed');
  });

  it('handles two concurrent status updates with one 200 and one 409 across 5 runs', async () => {
    const app = getTestApp();
    const sa = await seedAdmin({ email: 'conc-sa@example.test', role: 'superadmin' });
    const { cookieHeader } = createAdminAgent(sa);

    for (let run = 0; run < 5; run += 1) {
      const cust = await seedCustomer({ loanNumber: `CONC${run}001` });
      const emi = await seedEmi({ customer: cust, month: '2026-12', status: 'pending' });

      const [r1, r2] = await Promise.all([
        request(app)
          .put(`/api/admin/emis/${emi._id}/status`)
          .set('Cookie', cookieHeader)
          .send({ status: 'failed' }),
        request(app)
          .put(`/api/admin/emis/${emi._id}/status`)
          .set('Cookie', cookieHeader)
          .send({ status: 'failed' })
      ]);

      const statuses = [r1.status, r2.status].sort((a, b) => a - b);
      expect(statuses).toEqual([200, 409]);
    }
  });

  it('skips changed rows on bulk-status with expectedStatus and filters awaiting-update accurately', async () => {
    const app = getTestApp();
    const sa = await seedAdmin({ email: 'await-sa@example.test', role: 'superadmin' });
    const { cookieHeader } = createAdminAgent(sa);

    const activeCust = await seedCustomer({ loanNumber: 'AWAIT01', isActive: true });
    const inactiveCust = await seedCustomer({ loanNumber: 'AWAIT02', isActive: false });

    const duePending = await seedEmi({
      customer: activeCust,
      month: '2026-11',
      dueDate: new Date('2026-11-05T00:00:00.000Z'),
      status: 'pending'
    });
    const dueTodayPending = await seedEmi({
      customer: activeCust,
      month: '2026-12',
      dueDate: new Date('2026-12-18T00:00:00.000Z'),
      status: 'pending'
    });
    await seedEmi({
      customer: activeCust,
      month: '2027-01',
      dueDate: new Date('2027-01-05T00:00:00.000Z'),
      status: 'pending'
    });
    const alreadyFailed = await seedEmi({
      customer: activeCust,
      month: '2026-10',
      dueDate: new Date('2026-10-05T00:00:00.000Z'),
      status: 'failed'
    });
    await seedEmi({
      customer: inactiveCust,
      month: '2026-12',
      dueDate: new Date('2026-12-05T00:00:00.000Z'),
      status: 'pending'
    });

    const awaitRes = await request(app)
      .get('/api/admin/emis/awaiting-update')
      .set('Cookie', cookieHeader);
    expect(awaitRes.status).toBe(200);
    expect(awaitRes.body.data.items.map((x) => x.id)).toEqual([
      String(duePending._id)
    ]);
    expect(awaitRes.body.data.customers).toEqual([
      expect.objectContaining({
        id: String(activeCust._id),
        loanNumber: 'AWAIT01',
        count: 1
      })
    ]);

    const filteredCustRes = await request(app)
      .get(`/api/admin/emis/awaiting-update?customerId=${inactiveCust._id}`)
      .set('Cookie', cookieHeader);
    expect(filteredCustRes.status).toBe(200);
    expect(filteredCustRes.body.data.items).toEqual([]);

    const bulkRes = await request(app)
      .put('/api/admin/emis/bulk-status')
      .set('Cookie', cookieHeader)
      .send({
        ids: [String(duePending._id), String(alreadyFailed._id)],
        status: 'paid',
        expectedStatus: 'pending',
        reason: 'Auto-pay cleared batch'
      });
    expect(bulkRes.status).toBe(200);
    expect(bulkRes.body.data.updated).toBe(1);
    expect(bulkRes.body.data.skipped).toHaveLength(1);
    expect(bulkRes.body.data.skipped[0].reason).toMatch(/Changed by someone else/i);

    const refreshed = await MonthlyEmi.findById(duePending._id).lean();
    expect(refreshed.status).toBe('paid');
  });

  it('batch-updates selected customer months across created and missing rows while rejecting upcoming months', async () => {
    const app = getTestApp();
    const staff = await seedAdmin({ email: 'cust-bulk-staff@example.test', role: 'staff' });
    const { cookieHeader } = createAdminAgent(staff);

    const cust = await seedCustomer({
      loanNumber: 'CUSTBULK1',
      loanStartDate: new Date('2026-08-05T00:00:00.000Z'),
      durationMonths: 12,
      emiDueDay: 5
    });
    const oct = await seedEmi({
      customer: cust,
      month: '2026-10',
      dueDate: new Date('2026-10-05T00:00:00.000Z'),
      status: 'pending'
    });
    await seedEmi({
      customer: cust,
      month: '2026-11',
      dueDate: new Date('2026-11-05T00:00:00.000Z'),
      status: 'paid',
      paidVia: 'razorpay',
      paidAt: new Date('2026-11-10T06:00:00.000Z')
    });

    // Reject upcoming/future month
    const futureRes = await request(app)
      .put(`/api/admin/customers/${cust._id}/emis/bulk-status`)
      .set('Cookie', cookieHeader)
      .send({ months: ['2027-01'], status: 'failed' });
    expect(futureRes.status).toBe(400);

    // Update mix of missing (2026-09, 2026-12), existing pending (2026-10), and Razorpay-paid (2026-11 -> skipped for staff)
    const okRes = await request(app)
      .put(`/api/admin/customers/${cust._id}/emis/bulk-status`)
      .set('Cookie', cookieHeader)
      .send({
        months: ['2026-09', '2026-10', '2026-11', '2026-12'],
        status: 'failed'
      });
    expect(okRes.status).toBe(200);
    expect(okRes.body.data.created).toBe(2);
    expect(okRes.body.data.updated).toBe(1);
    expect(okRes.body.data.skipped).toEqual([
      { month: '2026-11', reason: 'Paid via Razorpay' }
    ]);

    const octAfter = await MonthlyEmi.findById(oct._id).lean();
    const sepAfter = await MonthlyEmi.findOne({ customerId: cust._id, month: '2026-09' }).lean();
    const decAfter = await MonthlyEmi.findOne({ customerId: cust._id, month: '2026-12' }).lean();
    expect(octAfter.status).toBe('failed');
    expect(sepAfter.status).toBe('failed');
    expect(decAfter.status).toBe('failed');
  });

  it('supports listing EMIs across all months and all years as well as by year or monthNum', async () => {
    const app = getTestApp();
    const staff = await seedAdmin({ email: 'list-all@example.test', role: 'staff' });
    const { cookieHeader } = createAdminAgent(staff);

    const cust = await seedCustomer({
      loanNumber: 'ALLMON01',
      loanStartDate: new Date('2025-01-05T00:00:00.000Z'),
      durationMonths: 24,
      emiDueDay: 5
    });

    await seedEmi({
      customer: cust,
      month: '2025-11',
      dueDate: new Date('2025-11-05T00:00:00.000Z'),
      status: 'failed'
    });
    await seedEmi({
      customer: cust,
      month: '2025-12',
      dueDate: new Date('2025-12-05T00:00:00.000Z'),
      status: 'paid',
      paidVia: 'manual',
      paidAt: new Date('2025-12-06T00:00:00.000Z')
    });
    await seedEmi({
      customer: cust,
      month: '2026-11',
      dueDate: new Date('2026-11-05T00:00:00.000Z'),
      status: 'failed'
    });
    await seedEmi({
      customer: cust,
      month: '2026-12',
      dueDate: new Date('2026-12-05T00:00:00.000Z'),
      status: 'pending'
    });

    // All months & all years, failed only
    const allFailed = await request(app)
      .get('/api/admin/emis?status=failed')
      .set('Cookie', cookieHeader);
    expect(allFailed.status).toBe(200);
    expect(allFailed.body.data.counts).toEqual({ paid: 1, failed: 2, pending: 1 });
    expect(allFailed.body.data.total).toBe(2);
    expect(allFailed.body.data.items.map((i) => i.month)).toEqual(['2025-11', '2026-11']);

    // Filter by year only
    const year2025 = await request(app)
      .get('/api/admin/emis?year=2025')
      .set('Cookie', cookieHeader);
    expect(year2025.status).toBe(200);
    expect(year2025.body.data.counts).toEqual({ paid: 1, failed: 1, pending: 0 });
    expect(year2025.body.data.items.map((i) => i.month)).toEqual(['2025-11', '2025-12']);

    // Filter by monthNum across all years
    const decAllYears = await request(app)
      .get('/api/admin/emis?monthNum=12')
      .set('Cookie', cookieHeader);
    expect(decAllYears.status).toBe(200);
    expect(decAllYears.body.data.items.map((i) => i.month)).toEqual(['2025-12', '2026-12']);

    // Exact YYYY-MM still works
    const exactMonth = await request(app)
      .get('/api/admin/emis?month=2026-12')
      .set('Cookie', cookieHeader);
    expect(exactMonth.status).toBe(200);
    expect(exactMonth.body.data.items.map((i) => i.month)).toEqual(['2026-12']);
  });
});
