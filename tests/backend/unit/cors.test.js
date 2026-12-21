import { describe, it, expect, vi } from 'vitest';
import {
  parseCorsOrigins,
  createCorsMiddleware
} from '../../../backend/src/middleware/cors.js';

function createMockRes() {
  const headers = {};
  const res = {
    statusCode: 200,
    body: null,
    ended: false,
    vary(field) {
      const existing = headers.vary ? `${headers.vary}, ` : '';
      headers.vary = `${existing}${field}`;
    },
    setHeader(name, value) {
      headers[name.toLowerCase()] = value;
    },
    status(code) {
      res.statusCode = code;
      return res;
    },
    json(payload) {
      res.body = payload;
      return res;
    },
    end() {
      res.ended = true;
      return res;
    },
    getHeader(name) {
      return headers[name.toLowerCase()];
    }
  };
  return res;
}

describe('backend middleware/cors', () => {
  it('parses comma-separated origins, trims spaces, drops blanks, and normalizes origins', () => {
    expect(parseCorsOrigins('')).toEqual([]);
    expect(parseCorsOrigins(' ,  ')).toEqual([]);
    expect(
      parseCorsOrigins(
        ' https://pay.example.in/ , https://admin.example.in:8443, https://pay.example.in '
      )
    ).toEqual(['https://pay.example.in', 'https://admin.example.in:8443']);
  });

  it('rejects malformed URLs and non-http(s) protocols', () => {
    expect(() => parseCorsOrigins('not-a-url')).toThrow(/Invalid CORS origin/);
    expect(() => parseCorsOrigins('ftp://example.in')).toThrow(/http or https/);
    expect(() => parseCorsOrigins('javascript:alert(1)')).toThrow(/http or https/);
  });

  it('acts as a no-op when configured origins list is empty', () => {
    const middleware = createCorsMiddleware([]);
    const req = { method: 'OPTIONS', headers: { origin: 'https://pay.example.in' } };
    const res = createMockRes();
    const next = vi.fn();

    middleware(req, res, next);

    expect(next).toHaveBeenCalledOnce();
    expect(res.getHeader('access-control-allow-origin')).toBeUndefined();
    expect(res.ended).toBe(false);
  });

  it('sets CORS headers and responds 204 to allowed OPTIONS preflight requests', () => {
    const middleware = createCorsMiddleware([
      'https://pay.example.in',
      'https://admin.example.in'
    ]);
    const req = { method: 'OPTIONS', headers: { origin: 'https://admin.example.in' } };
    const res = createMockRes();
    const next = vi.fn();

    middleware(req, res, next);

    expect(next).not.toHaveBeenCalled();
    expect(res.statusCode).toBe(204);
    expect(res.ended).toBe(true);
    expect(res.getHeader('access-control-allow-origin')).toBe('https://admin.example.in');
    expect(res.getHeader('access-control-allow-credentials')).toBe('true');
    expect(res.getHeader('access-control-expose-headers')).toBe('Content-Disposition');
    expect(res.getHeader('access-control-allow-methods')).toContain('POST');
    expect(res.getHeader('access-control-allow-headers')).toBe('Content-Type,Authorization');
    expect(res.getHeader('vary')).toBe('Origin');
  });

  it('sets CORS headers and passes through allowed non-OPTIONS requests', () => {
    const middleware = createCorsMiddleware(['https://pay.example.in']);
    const req = { method: 'GET', headers: { origin: 'https://pay.example.in' } };
    const res = createMockRes();
    const next = vi.fn();

    middleware(req, res, next);

    expect(next).toHaveBeenCalledOnce();
    expect(res.getHeader('access-control-allow-origin')).toBe('https://pay.example.in');
    expect(res.getHeader('access-control-allow-credentials')).toBe('true');
    expect(res.getHeader('access-control-expose-headers')).toBe('Content-Disposition');
    expect(res.getHeader('vary')).toBe('Origin');
  });

  it('rejects disallowed OPTIONS preflight with 403 and omits ACAO on disallowed GET', () => {
    const middleware = createCorsMiddleware(['https://pay.example.in']);

    const preflightReq = { method: 'OPTIONS', headers: { origin: 'https://evil.example.com' } };
    const preflightRes = createMockRes();
    const nextPreflight = vi.fn();
    middleware(preflightReq, preflightRes, nextPreflight);

    expect(nextPreflight).not.toHaveBeenCalled();
    expect(preflightRes.statusCode).toBe(403);
    expect(preflightRes.body?.error?.code).toBe('FORBIDDEN');
    expect(preflightRes.getHeader('access-control-allow-origin')).toBeUndefined();
    expect(preflightRes.getHeader('vary')).toBe('Origin');

    const getReq = { method: 'GET', headers: { origin: 'https://evil.example.com' } };
    const getRes = createMockRes();
    const nextGet = vi.fn();
    middleware(getReq, getRes, nextGet);

    expect(nextGet).toHaveBeenCalledOnce();
    expect(getRes.getHeader('access-control-allow-origin')).toBeUndefined();
    expect(getRes.getHeader('vary')).toBe('Origin');
  });

  it('passes through requests that have no Origin header even when allowlist is set', () => {
    const middleware = createCorsMiddleware(['https://pay.example.in']);
    const req = { method: 'GET', headers: {} };
    const res = createMockRes();
    const next = vi.fn();

    middleware(req, res, next);

    expect(next).toHaveBeenCalledOnce();
    expect(res.getHeader('access-control-allow-origin')).toBeUndefined();
    expect(res.getHeader('vary')).toBeUndefined();
  });
});
