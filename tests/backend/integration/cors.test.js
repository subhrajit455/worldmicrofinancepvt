import { describe, it, expect, afterEach, vi } from 'vitest';
import request from 'supertest';

describe('CORS integration with Express app and env', () => {
  const originalCorsOrigins = process.env.CORS_ORIGINS;

  afterEach(() => {
    if (originalCorsOrigins === undefined) {
      delete process.env.CORS_ORIGINS;
    } else {
      process.env.CORS_ORIGINS = originalCorsOrigins;
    }
    vi.resetModules();
  });

  it('allows configured comma-separated origins, handles preflight, sets CORP, and blocks unknown preflights', async () => {
    process.env.CORS_ORIGINS = 'https://pay.example.in/ , https://admin.example.in';
    vi.resetModules();

    const { createApp } = await import('../../../backend/src/app.js');
    const app = createApp();

    const preflightAllowed = await request(app)
      .options('/api/admin/auth/login')
      .set('Origin', 'https://admin.example.in');

    expect(preflightAllowed.status).toBe(204);
    expect(preflightAllowed.headers['access-control-allow-origin']).toBe(
      'https://admin.example.in'
    );
    expect(preflightAllowed.headers['access-control-allow-credentials']).toBe('true');
    expect(preflightAllowed.headers['access-control-expose-headers']).toBe(
      'Content-Disposition'
    );
    expect(preflightAllowed.headers['cross-origin-resource-policy']).toBe('cross-origin');
    expect(preflightAllowed.headers.vary).toContain('Origin');

    const getAllowed = await request(app)
      .get('/api/health')
      .set('Origin', 'https://pay.example.in');

    expect([200, 503]).toContain(getAllowed.status);
    expect(getAllowed.headers['access-control-allow-origin']).toBe('https://pay.example.in');
    expect(getAllowed.headers['access-control-allow-credentials']).toBe('true');
    expect(getAllowed.headers['cross-origin-resource-policy']).toBe('cross-origin');

    const preflightBlocked = await request(app)
      .options('/api/admin/auth/login')
      .set('Origin', 'https://evil.example.com');

    expect(preflightBlocked.status).toBe(403);
    expect(preflightBlocked.body?.error?.code).toBe('FORBIDDEN');
    expect(preflightBlocked.headers['access-control-allow-origin']).toBeUndefined();
  });
});
