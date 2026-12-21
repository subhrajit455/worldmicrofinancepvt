import { describe, it, expect, beforeAll, beforeEach, afterAll } from 'vitest';
import request from 'supertest';
import { env } from '../../../backend/src/config/env.js';
import { TEST_MONGO_URI, assertTestDatabaseUri } from '../../helpers/envSetup.js';
import { connectTestDb, clearTestDb, disconnectTestDb } from '../../helpers/db.js';
import { seedAdmin } from '../../helpers/seed.js';
import { getTestApp, createAdminAgent } from '../../helpers/appAgent.js';

function cleanRegexSource(regex) {
  if (!regex || regex.fast_slash) {
    return '';
  }
  let src = regex.source || '';
  src = src
    .replace(/^\^/, '')
    .replace(/\\\/\?\(\?=\\\/\|\$\)$/, '')
    .replace(/\(\?=\\\/\|\$\)$/, '')
    .replace(/\\\//g, '/')
    .replace(/\$$/, '');
  if (src === '/' || src === '') {
    return '';
  }
  return src.startsWith('/') ? src : `/${src}`;
}

function collectAppRoutes(stack, prefix = '') {
  const routes = [];
  for (const layer of stack || []) {
    if (layer.route) {
      const routePath =
        prefix + (layer.route.path === '/' ? '' : layer.route.path);
      const fullPath = routePath || '/';
      const methods = Object.keys(layer.route.methods)
        .filter((m) => layer.route.methods[m])
        .map((m) => m.toUpperCase());
      for (const method of methods) {
        routes.push({ method, path: fullPath });
      }
    } else if (layer.name === 'router' && layer.handle?.stack) {
      const mountPath = cleanRegexSource(layer.regexp);
      routes.push(...collectAppRoutes(layer.handle.stack, prefix + mountPath));
    }
  }
  return routes;
}

const VALID_OBJECT_ID = '507f1f77bcf86cd799439011';

function materializePath(routePath) {
  return routePath
    .replace(':id', VALID_OBJECT_ID)
    .replace(':month', '2026-12')
    .replace(':orderId', 'order_TestOrder001')
    .replace(':paymentId', 'pay_TestPay001');
}

// Hard-coded protection expectations for >= 15 critical routes (independent of stack traversal)
const CRITICAL_ROUTE_RULES = [
  { key: 'POST /api/admin/auth/login', protection: 'public_admin_auth' },
  { key: 'POST /api/admin/auth/2fa/verify', protection: 'public_admin_auth' },
  { key: 'GET /api/admin/staff', protection: 'superadmin' },
  { key: 'POST /api/admin/staff', protection: 'superadmin' },
  { key: 'GET /api/admin/activity-log', protection: 'superadmin' },
  { key: 'PUT /api/admin/charges/settings', protection: 'superadmin' },
  { key: 'POST /api/admin/charges/preview', protection: 'superadmin' },
  { key: 'PUT /api/admin/payments/:id/review', protection: 'superadmin' },
  { key: 'GET /api/admin/customers', protection: 'admin' },
  { key: 'POST /api/admin/customers', protection: 'admin' },
  { key: 'PUT /api/admin/emis/bulk-status', protection: 'admin' },
  { key: 'GET /api/admin/reports/export', protection: 'admin' },
  { key: 'GET /api/admin/dashboard/summary', protection: 'admin' },
  { key: 'POST /api/webhooks/razorpay', protection: 'webhook' },
  { key: 'GET /api/pay/summary', protection: 'pay' },
  { key: 'POST /api/pay/create-order', protection: 'pay' },
  { key: 'GET /api/pay/status/:orderId', protection: 'pay' },
  { key: 'GET /api/pay/receipt/:paymentId', protection: 'pay' }
];

const PUBLIC_ADMIN_PATHS = new Set([
  'POST /api/admin/auth/login',
  'POST /api/admin/auth/2fa/verify'
]);

const SUPERADMIN_PATHS = new Set([
  'PUT /api/admin/charges/settings',
  'POST /api/admin/charges/preview',
  'GET /api/admin/staff',
  'POST /api/admin/staff',
  'PUT /api/admin/staff/:id',
  'POST /api/admin/staff/:id/reset-password',
  'GET /api/admin/activity-log',
  'PUT /api/admin/payments/:id/review'
]);

const PUBLIC_PAY_PATHS = new Set([
  'POST /api/pay/lookup',
  'POST /api/pay/verify-otp',
  'POST /api/pay/resend-otp',
  'POST /api/pay/logout'
]);

function expectedProtectionFor(key) {
  if (key === 'GET /api/health') return 'health';
  if (key === 'POST /api/webhooks/razorpay') return 'webhook';
  if (PUBLIC_ADMIN_PATHS.has(key)) return 'public_admin_auth';
  if (SUPERADMIN_PATHS.has(key)) return 'superadmin';
  if (key.includes(' /api/admin/')) return 'admin';
  if (PUBLIC_PAY_PATHS.has(key)) return 'public_pay';
  if (key.includes(' /api/pay/')) return 'pay';
  return null;
}

describe('test safety guards & route protection matrix', () => {
  beforeAll(async () => {
    await connectTestDb();
  });

  beforeEach(async () => {
    await clearTestDb();
  });

  afterAll(async () => {
    await disconnectTestDb();
  });

  it('enforces _test database safety and prevents backend/.env dotenv override', () => {
    expect(env.MONGO_URI).toBe(TEST_MONGO_URI);
    expect(() =>
      assertTestDatabaseUri('mongodb://127.0.0.1:27017/autopay_recovery?replicaSet=rs0')
    ).toThrow(/does not end with "_test"/);
    expect(() => assertTestDatabaseUri('')).toThrow(/does not end with "_test"/);
  });

  it('blocks outbound external HTTP/HTTPS calls in tests', async () => {
    await expect(fetch('https://example.com/')).rejects.toThrow(
      /Outbound network request blocked/
    );
  });

  it('protects every admin, superadmin, pay, and webhook route cleanly', async () => {
    const app = getTestApp();
    const discovered = collectAppRoutes(app._router?.stack || []);
    const discoveredKeys = new Set(discovered.map((r) => `${r.method} ${r.path}`));

    // Every hard-coded critical route must exist and agree on classification
    for (const rule of CRITICAL_ROUTE_RULES) {
      expect(discoveredKeys.has(rule.key)).toBe(true);
      expect(expectedProtectionFor(rule.key)).toBe(rule.protection);
    }

    // Fail automatically if any unknown/unclassified route is added
    for (const key of discoveredKeys) {
      expect(expectedProtectionFor(key)).not.toBeNull();
    }

    const staff = await seedAdmin({
      role: 'staff',
      email: 'matrix-staff@example.test',
      name: 'Matrix Staff'
    });
    const staffAgent = createAdminAgent(staff, '198.51.100.1');

    for (const { method, path } of discovered) {
      const key = `${method} ${path}`;
      const protection = expectedProtectionFor(key);
      const url = materializePath(path);

      if (protection === 'admin' || protection === 'superadmin') {
        const res = await request(app)[method.toLowerCase()](url)
          .set('X-Real-IP', '198.51.100.2')
          .set('Content-Type', 'application/json')
          .send(method === 'GET' ? undefined : {});
        expect(res.status, `Expected 401 without cookie on ${key}`).toBe(401);
      }

      if (protection === 'superadmin') {
        const res = await request(app)[method.toLowerCase()](url)
          .set('Cookie', staffAgent.cookieHeader)
          .set('X-Real-IP', '198.51.100.3')
          .set('Content-Type', 'application/json')
          .send(method === 'GET' ? undefined : { note: 'Staff should be forbidden' });
        expect(res.status, `Expected 403 for Staff on ${key}`).toBe(403);
      }

      if (protection === 'pay') {
        const res = await request(app)[method.toLowerCase()](url)
          .set('X-Real-IP', '198.51.100.4')
          .set('Content-Type', 'application/json')
          .send(method === 'GET' ? undefined : {});
        expect(res.status, `Expected 401 without pay_session on ${key}`).toBe(401);
      }
    }
  });
});
