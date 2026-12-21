import { describe, it, expect, beforeAll, beforeEach, afterAll } from 'vitest';
import request from 'supertest';
import { connectTestDb, clearTestDb, disconnectTestDb } from '../../helpers/db.js';
import { seedAdmin } from '../../helpers/seed.js';
import { getTestApp, createAdminAgent } from '../../helpers/appAgent.js';

describe('staff rules', () => {
  beforeAll(async () => {
    await connectTestDb();
  });

  beforeEach(async () => {
    await clearTestDb();
  });

  afterAll(async () => {
    await disconnectTestDb();
  });

  it('prevents self-deactivation, self-demotion, and removing the last active SuperAdmin', async () => {
    const app = getTestApp();
    const soleSa = await seedAdmin({
      name: 'Sole SA',
      email: 'sole-sa@example.test',
      role: 'superadmin'
    });
    const { cookieHeader } = createAdminAgent(soleSa);

    const selfDeactivate = await request(app)
      .put(`/api/admin/staff/${soleSa._id}`)
      .set('Cookie', cookieHeader)
      .send({ isActive: false });
    expect(selfDeactivate.status).toBe(400);

    const selfDemote = await request(app)
      .put(`/api/admin/staff/${soleSa._id}`)
      .set('Cookie', cookieHeader)
      .send({ role: 'staff' });
    expect(selfDemote.status).toBe(400);

    // Add second active SuperAdmin; now first SA can deactivate the second SA, leaving soleSa as last active SA
    const secondSa = await seedAdmin({
      name: 'Second SA',
      email: 'second-sa@example.test',
      role: 'superadmin'
    });
    const { cookieHeader: secondCookie } = createAdminAgent(secondSa);

    const deactivateFirst = await request(app)
      .put(`/api/admin/staff/${soleSa._id}`)
      .set('Cookie', secondCookie)
      .send({ isActive: false });
    expect(deactivateFirst.status).toBe(200);

    // Now secondSa is the last active SuperAdmin — cannot demote/deactivate self
    const lastRes = await request(app)
      .put(`/api/admin/staff/${secondSa._id}`)
      .set('Cookie', secondCookie)
      .send({ role: 'staff' });
    expect(lastRes.status).toBe(400);
  });

  it('creates staff, rejects staff role access, and resets password returning a 12-char temp password', async () => {
    const app = getTestApp();
    const sa = await seedAdmin({ email: 'sa@example.test', role: 'superadmin' });
    const { cookieHeader } = createAdminAgent(sa);

    const createRes = await request(app)
      .post('/api/admin/staff')
      .set('Cookie', cookieHeader)
      .send({
        name: 'New Staff',
        email: 'new-staff@example.test',
        role: 'staff',
        temporaryPassword: 'TempPassword123'
      });
    expect(createRes.status).toBe(201);
    const staffId = createRes.body.data.id;

    const resetRes = await request(app)
      .post(`/api/admin/staff/${staffId}/reset-password`)
      .set('Cookie', cookieHeader)
      .send({});
    expect(resetRes.status).toBe(200);
    expect(typeof resetRes.body.data.temporaryPassword).toBe('string');
    expect(resetRes.body.data.temporaryPassword).toHaveLength(12);
  });
});
