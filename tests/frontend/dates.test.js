import { describe, it, expect, vi, afterEach } from 'vitest';
import {
  currentIstYearMonth,
  currentIstMonth,
  formatDate,
  formatMonth
} from '../../frontend/src/shared/utils/dates.js';

afterEach(() => {
  vi.useRealTimers();
});

describe('frontend shared/utils/dates', () => {
  it('computes default IST year and month around UTC/IST midnight', () => {
    vi.useFakeTimers();

    vi.setSystemTime(new Date('2026-12-31T18:29:59.000Z'));
    expect(currentIstYearMonth()).toEqual({ year: '2026', month: '12' });
    expect(currentIstMonth()).toBe('2026-12');

    vi.setSystemTime(new Date('2026-12-31T18:30:00.000Z'));
    expect(currentIstYearMonth()).toEqual({ year: '2027', month: '01' });
    expect(currentIstMonth()).toBe('2027-01');
  });

  it('formats dates and months in DESIGN.md format', () => {
    expect(formatDate('2026-12-12T00:00:00.000Z')).toBe('12 Dec 2026');
    expect(formatDate('2026-01-05')).toBe('05 Jan 2026');
    expect(formatDate(null)).toBe('-');

    expect(formatMonth('2026-12')).toBe('Dec 2026');
    expect(formatMonth('2026-01')).toBe('Jan 2026');
    expect(formatMonth('')).toBe('-');
  });
});
