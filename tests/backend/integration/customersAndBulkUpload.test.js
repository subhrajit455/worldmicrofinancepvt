import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, it, expect, beforeAll, beforeEach, afterEach, afterAll, vi } from 'vitest';
import request from 'supertest';
import { Customer } from '../../../backend/src/models/Customer.js';
import { MonthlyEmi } from '../../../backend/src/models/MonthlyEmi.js';
import { Payment } from '../../../backend/src/models/Payment.js';
import { ActivityLog } from '../../../backend/src/models/ActivityLog.js';
import { connectTestDb, clearTestDb, disconnectTestDb } from '../../helpers/db.js';
import { seedAdmin, seedChargeSettings, seedCustomer, seedEmi } from '../../helpers/seed.js';
import { getTestApp, createAdminAgent } from '../../helpers/appAgent.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const fixture500Path = path.resolve(__dirname, '../../fixtures/customers-500.xlsx');

describe('customers CRUD, schedule locking, and bulk upload', () => {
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

  it('creates customer, rejects duplicates (409), rejects loanNumber edits, rejects formula names, and locks schedule fields once EMI rows exist', async () => {
    const app = getTestApp();
    const sa = await seedAdmin({ email: 'cust-sa@example.test', role: 'superadmin' });
    const { cookieHeader } = createAdminAgent(sa);

    const badName = await request(app)
      .post('/api/admin/customers')
      .set('Cookie', cookieHeader)
      .send({
        name: '=SUM(1)',
        phone: '9876543210',
        loanNumber: 'LN900001',
        loanStartDate: '2026-01-05',
        durationMonths: 12,
        emiAmount: 534000,
        emiDueDay: 5
      });
    expect(badName.status).toBe(400);

    const createRes = await request(app)
      .post('/api/admin/customers')
      .set('Cookie', cookieHeader)
      .send({
        name: 'Biswajit Biswas',
        phone: '+91 98765 43210',
        email: 'b@example.test',
        loanNumber: 'ln900002',
        loanStartDate: '2026-12-10',
        durationMonths: 12,
        emiAmount: 534000,
        emiDueDay: 20
      });
    expect(createRes.status).toBe(201);
    expect(createRes.body.data.loanNumber).toBe('LN900002');
    const customerId = createRes.body.data.id;

    // Duplicate loanNumber -> 409
    const dupRes = await request(app)
      .post('/api/admin/customers')
      .set('Cookie', cookieHeader)
      .send({
        name: 'Other Person',
        phone: '9876543211',
        loanNumber: 'LN900002',
        loanStartDate: '2026-12-10',
        durationMonths: 12,
        emiAmount: 534000,
        emiDueDay: 20
      });
    expect(dupRes.status).toBe(409);

    // Changing loanNumber -> 400
    const loanEditRes = await request(app)
      .put(`/api/admin/customers/${customerId}`)
      .set('Cookie', cookieHeader)
      .send({ loanNumber: 'LN999999' });
    expect(loanEditRes.status).toBe(400);

    // Customer started 2026-12-10 with dueDay 20 has no due EMIs on 2026-12-18 -> seed an EMI row now
    const doc = await Customer.findById(customerId);
    await seedEmi({ customer: doc, month: '2026-12', status: 'pending' });

    const lockRes = await request(app)
      .put(`/api/admin/customers/${customerId}`)
      .set('Cookie', cookieHeader)
      .send({ emiDueDay: 25 });
    expect(lockRes.status).toBe(400);
    expect(lockRes.body.error.message).toMatch(/loan schedule cannot be changed/i);

    // Allowed edit still works
    const okEdit = await request(app)
      .put(`/api/admin/customers/${customerId}`)
      .set('Cookie', cookieHeader)
      .send({ name: 'Biswajit Updated', emiAmount: 600000 });
    expect(okEdit.status).toBe(200);
    expect(okEdit.body.data.name).toBe('Biswajit Updated');
  });

  it('validates the 500-row xlsx fixture (485 valid, 15 errors), imports 485, and reports 485 duplicates on second import', async () => {
    const app = getTestApp();
    const sa = await seedAdmin({ email: 'upload-sa@example.test', role: 'superadmin' });
    const { cookieHeader } = createAdminAgent(sa);

    // Fixture expects LOAN-0001 to already exist in DB before running
    await seedCustomer({ loanNumber: 'LOAN-0001', phone: '9876500000', createdBy: sa._id });

    // Invalid dryRun rejected
    const badDryRun = await request(app)
      .post('/api/admin/customers/bulk-upload?dryRun=yes')
      .set('Cookie', cookieHeader)
      .attach('file', fixture500Path);
    expect(badDryRun.status).toBe(400);

    // Dry run
    const dryRes = await request(app)
      .post('/api/admin/customers/bulk-upload?dryRun=true')
      .set('Cookie', cookieHeader)
      .attach('file', fixture500Path);
    expect(dryRes.status).toBe(200);
    expect(dryRes.body.data.dryRun).toBe(true);
    expect(dryRes.body.data.totalRows).toBe(500);
    expect(dryRes.body.data.validRows).toBe(485);
    expect(dryRes.body.data.errorCount).toBe(15);
    expect(await Customer.countDocuments()).toBe(1);

    // Confirmed import
    const importRes = await request(app)
      .post('/api/admin/customers/bulk-upload?dryRun=false')
      .set('Cookie', cookieHeader)
      .attach('file', fixture500Path);
    expect(importRes.status).toBe(200);
    expect(importRes.body.data.importedRows).toBe(485);
    expect(importRes.body.data.skippedRows).toBe(15);
    expect(await Customer.countDocuments()).toBe(486);

    // Second import -> 0 valid, all 485 newly imported rows now report Already exists (500 errors)
    const secondRes = await request(app)
      .post('/api/admin/customers/bulk-upload?dryRun=true')
      .set('Cookie', cookieHeader)
      .attach('file', fixture500Path);
    expect(secondRes.status).toBe(200);
    expect(secondRes.body.data.validRows).toBe(0);
    expect(secondRes.body.data.errorCount).toBe(500);
  });

  it('supports UTF-8 BOM CSV upload, rejects formula-injected CSV rows, oversize files, and bad file types', async () => {
    const app = getTestApp();
    const sa = await seedAdmin({ email: 'csv-sa@example.test', role: 'superadmin' });
    const { cookieHeader } = createAdminAgent(sa);

    const csvContent =
      '\uFEFFName,Phone,Email,Loan Number,Loan Start Date,Duration (months),EMI Amount (Rs),EMI Due Day\n' +
      'Anita Das,9876543219,anita@example.test,CSVLOAN01,2026-01-05,12,5340.50,5\n' +
      '=SUM(1),9876543218,bad@example.test,CSVLOAN02,2026-01-05,12,5340,5\n';

    const csvRes = await request(app)
      .post('/api/admin/customers/bulk-upload?dryRun=false')
      .set('Cookie', cookieHeader)
      .attach('file', Buffer.from(csvContent, 'utf8'), {
        filename: 'customers.csv',
        contentType: 'text/csv'
      });
    expect(csvRes.status).toBe(200);
    expect(csvRes.body.data.importedRows).toBe(1);
    expect(csvRes.body.data.errorCount).toBe(1);
    expect(csvRes.body.data.errors[0].field).toBe('name');

    // Wrong file type (.txt)
    const badExt = await request(app)
      .post('/api/admin/customers/bulk-upload?dryRun=true')
      .set('Cookie', cookieHeader)
      .attach('file', Buffer.from('hello'), {
        filename: 'customers.txt',
        contentType: 'text/plain'
      });
    expect(badExt.status).toBe(400);

    // Oversize (> 5 MB)
    const bigBuf = Buffer.alloc(5 * 1024 * 1024 + 10, 65);
    const tooBig = await request(app)
      .post('/api/admin/customers/bulk-upload?dryRun=true')
      .set('Cookie', cookieHeader)
      .attach('file', bigBuf, {
        filename: 'big.csv',
        contentType: 'text/csv'
      });
    expect(tooBig.status).toBe(400);
  });

  it('includes failedCount and calculated dueAmount on customer list items', async () => {
    const app = getTestApp();
    const staff = await seedAdmin({ email: 'listdue@example.test', role: 'staff' });
    const { cookieHeader } = createAdminAgent(staff);

    await seedChargeSettings();

    const withDues = await seedCustomer({ loanNumber: 'LISTDUE1', name: 'Due Customer' });
    const noDues = await seedCustomer({ loanNumber: 'LISTCLR1', name: 'Clear Customer' });

    await seedEmi({
      customer: withDues,
      month: '2026-11',
      dueDate: new Date('2026-11-05T00:00:00.000Z'),
      status: 'failed'
    });
    await seedEmi({
      customer: withDues,
      month: '2026-12',
      dueDate: new Date('2026-12-10T00:00:00.000Z'),
      status: 'failed'
    });
    await seedEmi({
      customer: noDues,
      month: '2026-12',
      dueDate: new Date('2026-12-10T00:00:00.000Z'),
      status: 'paid',
      paidVia: 'manual',
      paidAt: new Date('2026-12-11T00:00:00.000Z')
    });

    const res = await request(app)
      .get('/api/admin/customers')
      .set('Cookie', cookieHeader);
    expect(res.status).toBe(200);

    const byLoan = new Map(res.body.data.items.map((item) => [item.loanNumber, item]));
    expect(byLoan.get('LISTDUE1').failedCount).toBe(2);
    expect(byLoan.get('LISTDUE1').dueAmount).toBe(1156500);
    expect(byLoan.get('LISTCLR1').failedCount).toBe(0);
    expect(byLoan.get('LISTCLR1').dueAmount).toBe(0);
  });

  it('deletes a customer without payment records along with unpaid EMIs, and blocks deletion when payment records exist', async () => {
    const app = getTestApp();
    const staff = await seedAdmin({ email: 'delcust@example.test', role: 'staff' });
    const { cookieHeader } = createAdminAgent(staff);

    const deletable = await seedCustomer({ loanNumber: 'DELCUST1', name: 'Deletable One' });
    await seedEmi({ customer: deletable, month: '2026-11', status: 'pending' });
    await seedEmi({ customer: deletable, month: '2026-12', status: 'failed' });

    const withPayment = await seedCustomer({ loanNumber: 'NODEL01', name: 'Paid Customer' });
    const paidEmi = await seedEmi({
      customer: withPayment,
      month: '2026-12',
      status: 'paid',
      paidVia: 'razorpay',
      paidAt: new Date('2026-12-10T06:00:00.000Z')
    });
    await Payment.create({
      orderId: 'order_del_test_01',
      paymentId: 'pay_del_test_01',
      receiptNo: 'RCP-2026-990001',
      customerId: withPayment._id,
      loanNumber: withPayment.loanNumber,
      emiIds: [paidEmi._id],
      currency: 'INR',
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
      },
      status: 'paid',
      paidAt: new Date('2026-12-10T06:00:00.000Z')
    });

    // Cannot delete customer with payment records -> 409
    const blocked = await request(app)
      .delete(`/api/admin/customers/${withPayment._id}`)
      .set('Cookie', cookieHeader);
    expect(blocked.status).toBe(409);
    expect(await Customer.findById(withPayment._id)).not.toBeNull();

    // Can delete customer without payment records -> 200, removes customer & EMIs, writes activity log
    const ok = await request(app)
      .delete(`/api/admin/customers/${deletable._id}`)
      .set('Cookie', cookieHeader);
    expect(ok.status).toBe(200);
    expect(ok.body.data.deletedEmiCount).toBe(2);
    expect(await Customer.findById(deletable._id)).toBeNull();
    expect(await MonthlyEmi.countDocuments({ customerId: deletable._id })).toBe(0);

    const logEntry = await ActivityLog.findOne({
      action: 'customer.delete',
      entityId: deletable._id
    }).lean();
    expect(logEntry).not.toBeNull();
    expect(logEntry.before.loanNumber).toBe('DELCUST1');
  });

  it('derives loanStatus as closed only when all durationMonths EMIs are paid, and filters by loanStatus', async () => {
    const app = getTestApp();
    const staff = await seedAdmin({ email: 'statusfilter@example.test', role: 'staff' });
    const { cookieHeader } = createAdminAgent(staff);

    const closedCust = await seedCustomer({
      loanNumber: 'CLOSED01',
      name: 'Closed Loan',
      loanStartDate: new Date('2026-09-05T00:00:00.000Z'),
      durationMonths: 2,
      emiDueDay: 5,
      isActive: true
    });
    await seedEmi({
      customer: closedCust,
      month: '2026-10',
      dueDate: new Date('2026-10-05T00:00:00.000Z'),
      status: 'paid',
      paidVia: 'manual',
      paidAt: new Date('2026-10-06T00:00:00.000Z')
    });
    await seedEmi({
      customer: closedCust,
      month: '2026-11',
      dueDate: new Date('2026-11-05T00:00:00.000Z'),
      status: 'paid',
      paidVia: 'manual',
      paidAt: new Date('2026-11-06T00:00:00.000Z')
    });

    const overdueEndedCust = await seedCustomer({
      loanNumber: 'OPEN0001',
      name: 'Tenure Ended But Unpaid',
      loanStartDate: new Date('2026-09-05T00:00:00.000Z'),
      durationMonths: 2,
      emiDueDay: 5,
      isActive: true
    });
    await seedEmi({
      customer: overdueEndedCust,
      month: '2026-10',
      dueDate: new Date('2026-10-05T00:00:00.000Z'),
      status: 'paid',
      paidVia: 'manual',
      paidAt: new Date('2026-10-06T00:00:00.000Z')
    });
    await seedEmi({
      customer: overdueEndedCust,
      month: '2026-11',
      dueDate: new Date('2026-11-05T00:00:00.000Z'),
      status: 'failed'
    });

    const inactiveCust = await seedCustomer({
      loanNumber: 'INACTV01',
      name: 'Inactive Customer',
      isActive: false
    });

    const detail = await request(app)
      .get(`/api/admin/customers/${closedCust._id}`)
      .set('Cookie', cookieHeader);
    expect(detail.status).toBe(200);
    expect(detail.body.data.loanStatus).toBe('closed');

    const allRes = await request(app)
      .get('/api/admin/customers')
      .set('Cookie', cookieHeader);
    expect(allRes.status).toBe(200);
    const byLoan = new Map(allRes.body.data.items.map((c) => [c.loanNumber, c.loanStatus]));
    expect(byLoan.get('CLOSED01')).toBe('closed');
    expect(byLoan.get('OPEN0001')).toBe('active');
    expect(byLoan.get('INACTV01')).toBe('inactive');

    const closedFilter = await request(app)
      .get('/api/admin/customers?loanStatus=closed')
      .set('Cookie', cookieHeader);
    expect(closedFilter.status).toBe(200);
    expect(closedFilter.body.data.items.map((c) => c.loanNumber)).toEqual(['CLOSED01']);

    const activeFilter = await request(app)
      .get('/api/admin/customers?loanStatus=active')
      .set('Cookie', cookieHeader);
    expect(activeFilter.status).toBe(200);
    expect(activeFilter.body.data.items.map((c) => c.loanNumber)).toEqual(['OPEN0001']);

    const inactiveFilter = await request(app)
      .get('/api/admin/customers?loanStatus=inactive')
      .set('Cookie', cookieHeader);
    expect(inactiveFilter.status).toBe(200);
    expect(inactiveFilter.body.data.items.map((c) => c.loanNumber)).toEqual(['INACTV01']);
    expect(inactiveCust.isActive).toBe(false);
  });
});
