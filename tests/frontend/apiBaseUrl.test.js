import { describe, it, expect } from 'vitest';
import { resolveApiBaseUrl } from '../../frontend/src/shared/services/apiBaseUrl.js';

describe('frontend shared/services/apiBaseUrl', () => {
  it('defaults to /api when unset or blank', () => {
    expect(resolveApiBaseUrl(undefined)).toBe('/api');
    expect(resolveApiBaseUrl('')).toBe('/api');
    expect(resolveApiBaseUrl('   ')).toBe('/api');
  });

  it('normalizes origin URLs and preserves existing /api suffix', () => {
    expect(resolveApiBaseUrl('https://api.example.in')).toBe('https://api.example.in/api');
    expect(resolveApiBaseUrl('https://api.example.in/')).toBe('https://api.example.in/api');
    expect(resolveApiBaseUrl('https://api.example.in/api')).toBe('https://api.example.in/api');
    expect(resolveApiBaseUrl('https://api.example.in/api/')).toBe('https://api.example.in/api');
  });
});
