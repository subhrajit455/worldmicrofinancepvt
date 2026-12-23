import { describe, it, expect, beforeAll, beforeEach, afterEach, afterAll, vi } from 'vitest';
import request from 'supertest';
import ExcelJS from '../../../backend/node_modules/exceljs/excel.js';
import { MonthlyEmi } from '../../../backend/src/models/MonthlyEmi.js';
import { ChargeSettings } from '../../../backend/src/models/ChargeSettings.js';
import { connectTestDb, clearTestDb, disconnectTestDb } from '../../helpers/db.js';
import {
  seedAdmin,
  seedChargeSettings,
  seedCustomer,
  seedEmi,
  seedPayment
} from '../../helpers/seed.js';
import { getTestApp, createAdminAgent, createPayAgent } from '../../helpers/appAgent.js';

function binaryParser(res, callback) {
  const chunks = [];
  res.on('data', (chunk) => chunks.push(chunk));
  res.on('end', () => callback(null, Buffer.concat(chunks)));
  res.on('error', (err) => callback(err));
}

describe('payments, PDF receipts, review resolve, reports, and dashboard', () => {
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

  it('allows customer to download only their own paid PDF receipt and uses frozen breakdown even after ChargeSettings change', async () => {
    const app = getTestApp();
    const sa = await seedAdmin({ email: 'rec-sa@example.test', role: 'superadmin' });
    await seedChargeSettings({ mode: 'per_day', amount: 5000, graceDays: 3, maxCap: 50000, gstPercent: 18 });

    const custA = await seedCustomer({ name: 'Customer A', loanNumber: 'RECA001', phone: '9876500101' });
    const custB = await seedCustomer({ name: 'Customer B', loanNumber: 'RECB001', phone: '9876500102' });
    const emiA = await seedEmi({
      customer: custA,
      month: '2026-12',
      status: 'paid',
      paidVia: 'razorpay',
      paidAt: new Date('2026-12-18T05:00:00.000Z')
    });

    const paidA = await seedPayment({
      customer: custA,
      emiIds: [emiA._id],
      orderId: 'order_RecA001',
      paymentId: 'pay_RecA001',
      receiptNo: 'RCP-2026-000101',
      status: 'paid',
      method: 'upi',
      paidAt: new Date('2026-12-18T05:00:00.000Z'),
      breakdown: {
        emi: 534000,
        lateDays: 10,
        charges: 50000,
        gst: 9000,
        total: 593000,
        items: [
          {
            emiId: emiA._id,
            month: '2026-12',
            dueDate: new Date('2026-12-05T00:00:00.000Z'),
            emi: 534000,
            lateDays: 10,
            charges: 50000,
            gst: 9000,
            total: 593000
          }
        ]
      }
    });

    await seedPayment({
      customer: custA,
      orderId: 'order_RecAUnpaid',
      paymentId: 'pay_RecAUnpaid',
      status: 'created'
    });

    const payA = createPayAgent(custA);
    const payB = createPayAgent(custB);
    const saAgent = createAdminAgent(sa);

    // Own paid receipt -> 200 PDF
    const ownPaid = await payA.request
      .get('/api/pay/receipt/pay_RecA001')
      .set('Cookie', payA.cookieHeader)
      .buffer(true)
      .parse(binaryParser);
    expect(ownPaid.status).toBe(200);
    expect(ownPaid.headers['content-type']).toMatch(/application\/pdf/);
    expect(ownPaid.headers['cache-control']).toMatch(/no-store/);
    expect(ownPaid.headers['content-disposition']).toContain('receipt-RCP-2026-000101.pdf');
    expect(ownPaid.body.subarray(0, 5).toString()).toBe('%PDF-');

    // Other customer's paid receipt -> 404
    const otherCust = await payB.request
      .get('/api/pay/receipt/pay_RecA001')
      .set('Cookie', payB.cookieHeader);
    expect(otherCust.status).toBe(404);

    // Own non-paid payment -> 404
    const unpaid = await payA.request
      .get('/api/pay/receipt/pay_RecAUnpaid')
      .set('Cookie', payA.cookieHeader);
    expect(unpaid.status).toBe(404);

    // Change ChargeSettings drastically, then download admin receipt PDF -> still valid & uses frozen breakdown
    await ChargeSettings.updateOne({ key: 'default' }, { $set: { amount: 99900, gstPercent: 28 } });
    const adminPdf = await request(app)
      .get(`/api/admin/payments/${paidA._id}/receipt`)
      .set('Cookie', saAgent.cookieHeader)
      .buffer(true)
      .parse(binaryParser);
    expect(adminPdf.status).toBe(200);
    expect(adminPdf.body.subarray(0, 5).toString()).toBe('%PDF-');
    expect(adminPdf.headers['content-disposition']).toContain('receipt-RCP-2026-000101.pdf');
    expect(Math.abs(adminPdf.body.length - ownPaid.body.length)).toBeLessThan(100);

    const detailAfter = await request(app)
      .get(`/api/admin/payments/${paidA._id}`)
      .set('Cookie', saAgent.cookieHeader);
    expect(detailAfter.status).toBe(200);
    expect(detailAfter.body.data.breakdown.charges).toBe(50000);
    expect(detailAfter.body.data.breakdown.gst).toBe(9000);
    expect(detailAfter.body.data.breakdown.total).toBe(593000);
  });

  it('resolves review atomically (SuperAdmin only, 409 on repeat)', async () => {
    const app = getTestApp();
    const sa = await seedAdmin({ email: 'rev-sa@example.test', role: 'superadmin' });
    const staff = await seedAdmin({ email: 'rev-staff@example.test', role: 'staff' });
    const saAgent = createAdminAgent(sa);
    const staffAgent = createAdminAgent(staff);

    const cust = await seedCustomer({ loanNumber: 'REV001' });
    const flagged = await seedPayment({
      customer: cust,
      orderId: 'order_Rev001',
      paymentId: 'pay_Rev001',
      receiptNo: 'RCP-2026-000201',
      status: 'paid',
      paidAt: new Date('2026-12-18T05:00:00.000Z'),
      reviewFlag: 'amount_mismatch'
    });

    const staffAttempt = await request(app)
      .put(`/api/admin/payments/${flagged._id}/review`)
      .set('Cookie', staffAgent.cookieHeader)
      .send({ note: 'Staff should fail' });
    expect(staffAttempt.status).toBe(403);

    const okResolve = await request(app)
      .put(`/api/admin/payments/${flagged._id}/review`)
      .set('Cookie', saAgent.cookieHeader)
      .send({ note: 'Checked with Razorpay' });
    expect(okResolve.status).toBe(200);

    const repeatResolve = await request(app)
      .put(`/api/admin/payments/${flagged._id}/review`)
      .set('Cookie', saAgent.cookieHeader)
      .send({ note: 'Second attempt' });
    expect(repeatResolve.status).toBe(409);
  });

  it('exports xlsx with numeric money cells and formula escaping, aligns dashboard/paid_list/payments totals across IST boundaries, enforces 366d/row caps before streaming, and rate limits 11th export', async () => {
    const app = getTestApp();
    const sa = await seedAdmin({ email: 'rep-sa@example.test', role: 'superadmin' });
    const limitSa = await seedAdmin({ email: 'replim-sa@example.test', role: 'superadmin' });
    const { cookieHeader } = createAdminAgent(sa);
    const { cookieHeader: limitCookie } = createAdminAgent(limitSa);

    const cust = await seedCustomer({
      name: '=SUM(1)',
      loanNumber: 'REPL001',
      phone: '9876500301'
    });

    // Dec IST payment: 2026-12-18T05:00:00Z
    const decEmi = await seedEmi({
      customer: cust,
      month: '2026-12',
      dueDate: new Date('2026-12-05T00:00:00.000Z'),
      status: 'paid',
      paidVia: 'razorpay',
      paidAt: new Date('2026-12-18T05:00:00.000Z')
    });
    await seedPayment({
      customer: cust,
      emiIds: [decEmi._id],
      orderId: 'order_DecRep1',
      paymentId: 'pay_DecRep1',
      receiptNo: 'RCP-2026-000301',
      status: 'paid',
      method: 'upi',
      paidAt: new Date('2026-12-18T05:00:00.000Z'),
      reviewFlag: 'amount_mismatch',
      breakdown: {
        emi: 534000,
        lateDays: 10,
        charges: 50000,
        gst: 9000,
        total: 593000,
        items: [
          {
            emiId: decEmi._id,
            month: '2026-12',
            dueDate: new Date('2026-12-05T00:00:00.000Z'),
            emi: 534000,
            lateDays: 10,
            charges: 50000,
            gst: 9000,
            total: 593000
          }
        ]
      }
    });

    // Jan 1 IST boundary payment: 2026-12-31T18:40:00Z -> must appear in 2027-01, NOT 2026-12!
    const janEmi = await seedEmi({
      customer: cust,
      month: '2027-01',
      dueDate: new Date('2027-01-05T00:00:00.000Z'),
      status: 'paid',
      paidVia: 'razorpay',
      paidAt: new Date('2026-12-31T18:40:00.000Z')
    });
    await seedPayment({
      customer: cust,
      emiIds: [janEmi._id],
      orderId: 'order_JanRep1',
      paymentId: 'pay_JanRep1',
      receiptNo: 'RCP-2027-000001',
      status: 'paid',
      method: 'card',
      paidAt: new Date('2026-12-31T18:40:00.000Z'),
      breakdown: {
        emi: 534000,
        lateDays: 0,
        charges: 0,
        gst: 0,
        total: 534000,
        items: [
          {
            emiId: janEmi._id,
            month: '2027-01',
            dueDate: new Date('2027-01-05T00:00:00.000Z'),
            emi: 534000,
            lateDays: 0,
            charges: 0,
            gst: 0,
            total: 534000
          }
        ]
      }
    });

    // Dashboard for 2026-12 must only count order_DecRep1
    const dashDec = await request(app)
      .get('/api/admin/dashboard/summary?month=2026-12')
      .set('Cookie', cookieHeader);
    expect(dashDec.status).toBe(200);
    expect(dashDec.body.data.recoveredAmount).toBe(534000);
    expect(dashDec.body.data.chargesCollected).toBe(50000);

    // Dashboard for 2027-01 must include 2026-12-31T18:40:00Z payment
    const dashJan = await request(app)
      .get('/api/admin/dashboard/summary?month=2027-01')
      .set('Cookie', cookieHeader);
    expect(dashJan.status).toBe(200);
    expect(dashJan.body.data.recoveredAmount).toBe(534000);
    expect(dashJan.body.data.chargesCollected).toBe(0);

    // Payments list for 2026-12-01..2026-12-31 IST matches Dec dashboard sum
    const payDecList = await request(app)
      .get('/api/admin/payments?status=paid&from=2026-12-01&to=2026-12-31')
      .set('Cookie', cookieHeader);
    expect(payDecList.status).toBe(200);
    expect(payDecList.body.data.items).toHaveLength(1);
    const listTotal = payDecList.body.data.items.reduce((acc, p) => acc + p.amount, 0);
    expect(listTotal).toBe(593000);

    // Export paid_list xlsx -> numeric money cells, formula-escaped name, Review Flag column, equals Payments total
    const paidListRes = await request(app)
      .get('/api/admin/reports/export?type=paid_list&format=xlsx&month=2026-12')
      .set('Cookie', cookieHeader)
      .buffer(true)
      .parse(binaryParser);
    expect(paidListRes.status).toBe(200);

    const wb1 = new ExcelJS.Workbook();
    await wb1.xlsx.load(paidListRes.body);
    const ws1 = wb1.getWorksheet('Paid List');
    expect(ws1.rowCount).toBe(2); // 1 header + 1 Dec payment (Jan boundary excluded)
    const row1 = ws1.getRow(2);
    expect(row1.getCell(2).value).toBe("'=SUM(1)");
    expect(typeof row1.getCell(5).value).toBe('number');
    expect(row1.getCell(5).value).toBe(5340);
    expect(row1.getCell(8).value).toBe(5930); // matches 593000 paise
    expect(row1.getCell(13).value).toBe('amount_mismatch');

    // Export payments xlsx -> numeric total and formula-escaped name
    const paymentsXlsx = await request(app)
      .get('/api/admin/reports/export?type=payments&format=xlsx&month=2026-12')
      .set('Cookie', cookieHeader)
      .buffer(true)
      .parse(binaryParser);
    expect(paymentsXlsx.status).toBe(200);
    const wb2 = new ExcelJS.Workbook();
    await wb2.xlsx.load(paymentsXlsx.body);
    const ws2 = wb2.getWorksheet('Payments');
    expect(ws2.getRow(2).getCell(4).value).toBe("'=SUM(1)");
    expect(typeof ws2.getRow(2).getCell(6).value).toBe('number');
    expect(ws2.getRow(2).getCell(6).value).toBe(5930);

    // > 366 days -> 400 JSON before any bytes
    const overRange = await request(app)
      .get('/api/admin/reports/export?type=payments&format=xlsx&from=2025-01-01&to=2026-12-31')
      .set('Cookie', cookieHeader);
    expect(overRange.status).toBe(400);
    expect(overRange.headers['content-type']).toMatch(/application\/json/);

    // > 1,000 rows for PDF -> 400 JSON TOO_MANY_ROWS before any PDF bytes written
    const bulkFailedEmis = Array.from({ length: 1001 }, (_, idx) => ({
      customerId: cust._id,
      loanNumber: `FAILCAP${idx}`,
      month: `2026-${String((idx % 12) + 1).padStart(2, '0')}`,
      dueDate: new Date('2026-12-05T00:00:00.000Z'),
      amount: 534000,
      status: 'failed'
    }));
    // Single customer+month unique index allows 12 months per customer -> seed distinct months? Wait:
    // customerId+month is unique on MonthlyEmi, so insert with distinct synthetic customerIds!
    const syntheticDocs = bulkFailedEmis.map((d) => ({
      ...d,
      customerId: new MonthlyEmi()._id,
      month: '2026-11'
    }));
    await MonthlyEmi.insertMany(syntheticDocs, { ordered: false });

    const overCapPdf = await request(app)
      .get('/api/admin/reports/export?type=failed_list&format=pdf&month=2026-11')
      .set('Cookie', cookieHeader);
    expect(overCapPdf.status).toBe(400);
    expect(overCapPdf.body.error.code).toBe('TOO_MANY_ROWS');
    expect(overCapPdf.headers['content-type']).toMatch(/application\/json/);

    // 11th export in 10 minutes -> 429 RATE_LIMITED (using fresh limitSa)
    for (let i = 0; i < 10; i += 1) {
      const ok = await request(app)
        .get('/api/admin/reports/export?type=paid_list&format=pdf&month=2026-12')
        .set('Cookie', limitCookie);
      expect(ok.status).toBe(200);
    }
    const eleventh = await request(app)
      .get('/api/admin/reports/export?type=paid_list&format=pdf&month=2026-12')
      .set('Cookie', limitCookie);
    expect(eleventh.status).toBe(429);
    expect(eleventh.body.error.code).toBe('RATE_LIMITED');

    // PDF exports for a 1-row period render on 1 page without an accidental blank first page
    const pdfAdmin = await seedAdmin({ email: 'pdfcheck-sa@example.test', role: 'superadmin' });
    const { cookieHeader: pdfCookie } = createAdminAgent(pdfAdmin);
    for (const type of ['payments', 'paid_list', 'failed_list']) {
      const monthParam = type === 'failed_list' ? '2026-12' : '2026-12';
      const pdfRes = await request(app)
        .get(`/api/admin/reports/export?type=${type}&format=pdf&month=${monthParam}`)
        .set('Cookie', pdfCookie)
        .buffer(true)
        .parse(binaryParser);
      expect(pdfRes.status).toBe(200);
      expect(pdfRes.headers['content-type']).toMatch(/application\/pdf/);
      const pdfStr = pdfRes.body.toString('latin1');
      expect(pdfStr.startsWith('%PDF-')).toBe(true);
      const pageMatches = pdfStr.match(/\/Type\s*\/Page\b/g) || [];
      expect(pageMatches).toHaveLength(1);
    }
  });
});
