import { describe, it, expect, beforeAll, beforeEach, afterEach, afterAll, vi } from 'vitest';
import request from 'supertest';
import { generateSync } from '../../../backend/node_modules/otplib/dist/index.js';
import { AdminUser } from '../../../backend/src/models/AdminUser.js';
import { signSessionToken } from '../../../backend/src/services/authService.js';
import { connectTestDb, clearTestDb, disconnectTestDb } from '../../helpers/db.js';
import { seedAdmin, DEFAULT_PASSWORD } from '../../helpers/seed.js';
import { getTestApp, createAdminAgent } from '../../helpers/appAgent.js';

describe('admin authentication, lockout, 2FA, and cookies', () => {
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

  it('returns generic Invalid email or password for wrong password, unknown email, inactive, and locked accounts', async () => {
    const app = getTestApp();
    await seedAdmin({ email: 'active@example.test', role: 'superadmin' });
    await seedAdmin({ email: 'inactive@example.test', role: 'staff', isActive: false });
    await seedAdmin({
      email: 'locked@example.test',
      role: 'staff',
      failedLoginCount: 5,
      lockedUntil: new Date('2026-12-18T06:10:00.000Z')
    });

    const cases = [
      { email: 'active@example.test', password: 'WrongPassword1', ip: '198.51.100.11' },
      { email: 'unknown@example.test', password: DEFAULT_PASSWORD, ip: '198.51.100.12' },
      { email: 'inactive@example.test', password: DEFAULT_PASSWORD, ip: '198.51.100.13' },
      { email: 'locked@example.test', password: DEFAULT_PASSWORD, ip: '198.51.100.14' }
    ];

    for (const c of cases) {
      const res = await request(app)
        .post('/api/admin/auth/login')
        .set('X-Real-IP', c.ip)
        .send({ email: c.email, password: c.password });

      expect(res.status).toBe(401);
      expect(res.body.error.message).toBe('Invalid email or password');
    }
  });

  it('locks account after 5 failures for 15 minutes and unlocks after lockout expires', async () => {
    const app = getTestApp();
    await seedAdmin({ email: 'locktest@example.test', role: 'superadmin' });

    for (let i = 0; i < 5; i += 1) {
      const res = await request(app)
        .post('/api/admin/auth/login')
        .set('X-Real-IP', `198.51.100.${20 + i}`)
        .send({ email: 'locktest@example.test', password: 'WrongPassword99' });
      expect(res.status).toBe(401);
      expect(res.body.error.message).toBe('Invalid email or password');
    }

    const user = await AdminUser.findOne({ email: 'locktest@example.test' }).lean();
    expect(user.failedLoginCount).toBe(5);
    expect(user.lockedUntil).toBeTruthy();

    // Right password still rejected with generic message during 15m lockout
    const blocked = await request(app)
      .post('/api/admin/auth/login')
      .set('X-Real-IP', '198.51.100.26')
      .send({ email: 'locktest@example.test', password: DEFAULT_PASSWORD });
    expect(blocked.status).toBe(401);
    expect(blocked.body.error.message).toBe('Invalid email or password');

    // Advance 15m + 1s
    vi.setSystemTime(new Date('2026-12-18T06:15:01.000Z'));

    const allowed = await request(app)
      .post('/api/admin/auth/login')
      .set('X-Real-IP', '198.51.100.27')
      .send({ email: 'locktest@example.test', password: DEFAULT_PASSWORD });
    expect(allowed.status).toBe(200);
    expect(allowed.body.data.user.email).toBe('locktest@example.test');
  });

  it('enforces mustChangePassword on backend routes except /me, /change-password, and /logout', async () => {
    const app = getTestApp();
    const admin = await seedAdmin({
      email: 'mustchange@example.test',
      mustChangePassword: true
    });
    const { cookieHeader } = createAdminAgent(admin, '198.51.100.30');

    const customersRes = await request(app)
      .get('/api/admin/customers')
      .set('Cookie', cookieHeader);
    expect(customersRes.status).toBe(403);
    expect(customersRes.body.error.code).toBe('PASSWORD_CHANGE_REQUIRED');

    const meRes = await request(app)
      .get('/api/admin/auth/me')
      .set('Cookie', cookieHeader);
    expect(meRes.status).toBe(200);
    expect(meRes.body.data.mustChangePassword).toBe(true);

    vi.setSystemTime(new Date('2026-12-18T06:00:02.000Z'));
    const changeRes = await request(app)
      .post('/api/admin/auth/change-password')
      .set('Cookie', cookieHeader)
      .send({ currentPassword: DEFAULT_PASSWORD, newPassword: 'NewStrongPassword99' });
    expect(changeRes.status).toBe(200);

    // Old token issued before passwordChangedAt must now be rejected
    const staleRes = await request(app)
      .get('/api/admin/customers')
      .set('Cookie', cookieHeader);
    expect(staleRes.status).toBe(401);

    // New cookie from change-password works
    const newCookies = changeRes.headers['set-cookie'];
    const okRes = await request(app)
      .get('/api/admin/customers')
      .set('Cookie', newCookies);
    expect(okRes.status).toBe(200);
  });

  it('rejects tokens issued before passwordChangedAt', async () => {
    const app = getTestApp();
    const admin = await seedAdmin({
      email: 'stale@example.test',
      passwordChangedAt: new Date('2026-12-18T05:00:00.000Z')
    });
    const token = signSessionToken(admin);

    await AdminUser.updateOne(
      { _id: admin._id },
      { $set: { passwordChangedAt: new Date('2026-12-18T06:00:05.000Z') } }
    );

    const res = await request(app)
      .get('/api/admin/auth/me')
      .set('Cookie', `admin_session=${token}`);
    expect(res.status).toBe(401);
  });

  it('supports 2FA setup, enable, login pending cookie, and rejects replayed TOTP codes', async () => {
    const app = getTestApp();
    const admin = await seedAdmin({ email: 'twofa@example.test' });
    const { cookieHeader } = createAdminAgent(admin, '198.51.100.35');

    const setupRes = await request(app)
      .post('/api/admin/auth/2fa/setup')
      .set('Cookie', cookieHeader)
      .send({});
    expect(setupRes.status).toBe(200);
    const { secret } = setupRes.body.data;

    const code = generateSync({ secret });
    const enableRes = await request(app)
      .post('/api/admin/auth/2fa/enable')
      .set('Cookie', cookieHeader)
      .send({ code });
    expect(enableRes.status).toBe(200);

    // Login sets admin_pending cookie with Path=/api/admin/auth and Max-Age=300
    const loginRes = await request(app)
      .post('/api/admin/auth/login')
      .set('X-Real-IP', '198.51.100.36')
      .send({ email: 'twofa@example.test', password: DEFAULT_PASSWORD });
    expect(loginRes.status).toBe(200);
    expect(loginRes.body.data.twoFactorRequired).toBe(true);

    const pendingCookies = loginRes.headers['set-cookie'];
    expect(pendingCookies[0]).toMatch(/admin_pending=/);
    expect(pendingCookies[0]).toMatch(/HttpOnly/i);
    expect(pendingCookies[0]).toMatch(/SameSite=Strict/i);
    expect(pendingCookies[0]).toMatch(/Path=\/api\/admin\/auth/);
    expect(pendingCookies[0]).toMatch(/Max-Age=300/);

    // Same TOTP step used at enableRes must be rejected as replay!
    const replayRes = await request(app)
      .post('/api/admin/auth/2fa/verify')
      .set('Cookie', pendingCookies)
      .send({ code });
    expect(replayRes.status).toBe(401);

    // Advance 30 seconds for next TOTP window
    vi.setSystemTime(new Date('2026-12-18T06:00:35.000Z'));
    const nextCode = generateSync({ secret });

    const verifyRes = await request(app)
      .post('/api/admin/auth/2fa/verify')
      .set('Cookie', pendingCookies)
      .send({ code: nextCode });
    expect(verifyRes.status).toBe(200);

    const sessionCookie = verifyRes.headers['set-cookie'].find((c) =>
      c.startsWith('admin_session=')
    );
    expect(sessionCookie).toBeTruthy();
    expect(sessionCookie).toMatch(/HttpOnly/i);
    expect(sessionCookie).toMatch(/SameSite=Strict/i);
    expect(sessionCookie).toMatch(/Path=\/api\/admin;/);
    expect(sessionCookie).toMatch(/Max-Age=28800/);
  });
});
