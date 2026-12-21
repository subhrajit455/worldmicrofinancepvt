import { describe, it, expect, beforeAll, beforeEach, afterEach, afterAll, vi } from 'vitest';
import request from 'supertest';
import mongoose from '../../../backend/node_modules/mongoose/index.js';
import { MonthlyEmi } from '../../../backend/src/models/MonthlyEmi.js';
import { connectTestDb, clearTestDb, disconnectTestDb } from '../../helpers/db.js';
import { seedAdmin } from '../../helpers/seed.js';
import { getTestApp, createAdminAgent } from '../../helpers/appAgent.js';

describe('report 50,001-row xlsx cap', () => {
  beforeAll(async () => {
    await connectTestDb();
  });

  beforeEach(async () => {
    await clearTestDb();
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-18T06:00:00.000Z'));
  });

  afterEach(async () => {
    vi.useRealTimers();
    await MonthlyEmi.deleteMany({ month: '2026-10', loanNumber: /^XLSXCAP/ });
  });

  afterAll(async () => {
    await disconnectTestDb();
  });

  it('returns 400 TOO_MANY_ROWS JSON before streaming when failed_list xlsx exceeds 50,000 rows', async () => {
    const app = getTestApp();
    const sa = await seedAdmin({ email: 'cap50k-sa@example.test', role: 'superadmin' });
    const { cookieHeader } = createAdminAgent(sa);

    const dueDate = new Date('2026-10-05T00:00:00.000Z');
    const docs = Array.from({ length: 50001 }, (_, i) => ({
      customerId: new mongoose.Types.ObjectId(),
      loanNumber: `XLSXCAP${i}`,
      month: '2026-10',
      dueDate,
      amount: 534000,
      status: 'failed'
    }));
    await MonthlyEmi.insertMany(docs, { ordered: false });

    const res = await request(app)
      .get('/api/admin/reports/export?type=failed_list&format=xlsx&month=2026-10')
      .set('Cookie', cookieHeader);

    expect(res.status).toBe(400);
    expect(res.headers['content-type']).toMatch(/application\/json/);
    expect(res.body.error.code).toBe('TOO_MANY_ROWS');
  });
});
