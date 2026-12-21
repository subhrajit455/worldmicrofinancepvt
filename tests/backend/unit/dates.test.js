import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, it, expect, vi, afterEach } from 'vitest';
import {
  todayIstString,
  todayIst,
  currentIstMonth,
  istDayRange,
  istMonthRange,
  istRangeFromDates,
  getScheduledMonths,
  getDueDateForMonth,
  formatUtcDate
} from '../../../backend/src/utils/dates.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const backendSrc = path.resolve(__dirname, '../../../backend/src');

afterEach(() => {
  vi.useRealTimers();
});

describe('backend dates & schedule helpers', () => {
  describe('EMI schedule rule', () => {
    it('starts strictly after loanStartDate when start is before, on, or after dueDay', () => {
      const before = getScheduledMonths({
        loanStartDate: '2026-01-05',
        emiDueDay: 20,
        durationMonths: 3
      });
      expect(before.map((x) => `${x.month}:${formatUtcDate(x.dueDate)}`)).toEqual([
        '2026-01:2026-01-20',
        '2026-02:2026-02-20',
        '2026-03:2026-03-20'
      ]);

      const onDueDay = getScheduledMonths({
        loanStartDate: '2026-01-05',
        emiDueDay: 5,
        durationMonths: 3
      });
      expect(onDueDay.map((x) => `${x.month}:${formatUtcDate(x.dueDate)}`)).toEqual([
        '2026-02:2026-02-05',
        '2026-03:2026-03-05',
        '2026-04:2026-04-05'
      ]);

      const afterDueDay = getScheduledMonths({
        loanStartDate: '2026-01-25',
        emiDueDay: 10,
        durationMonths: 2
      });
      expect(afterDueDay.map((x) => `${x.month}:${formatUtcDate(x.dueDate)}`)).toEqual([
        '2026-02:2026-02-10',
        '2026-03:2026-03-10'
      ]);
    });

    it('handles durationMonths across year rollover and dueDay 28', () => {
      const rollover = getScheduledMonths({
        loanStartDate: '2026-11-28',
        emiDueDay: 28,
        durationMonths: 4
      });
      expect(rollover.map((x) => formatUtcDate(x.dueDate))).toEqual([
        '2026-12-28',
        '2027-01-28',
        '2027-02-28',
        '2027-03-28'
      ]);
      expect(
        formatUtcDate(
          getDueDateForMonth(
            { loanStartDate: '2026-11-28', emiDueDay: 28, durationMonths: 4 },
            '2027-02'
          )
        )
      ).toBe('2027-02-28');
      expect(
        getDueDateForMonth(
          { loanStartDate: '2026-11-28', emiDueDay: 28, durationMonths: 4 },
          '2026-11'
        )
      ).toBeNull();
    });

    it('shares the single schedule helper across emiService, emiScheduleService, and customerService', () => {
      for (const rel of [
        'services/emiService.js',
        'services/emiScheduleService.js',
        'services/customerService.js'
      ]) {
        const src = fs.readFileSync(path.join(backendSrc, rel), 'utf8');
        expect(src).toMatch(/getScheduledMonths/);
      }
    });
  });

  describe('IST calendar helpers', () => {
    it('flips IST day around 18:30:00Z boundary', () => {
      vi.useFakeTimers();

      vi.setSystemTime(new Date('2026-12-31T18:29:59.000Z'));
      expect(todayIstString()).toBe('2026-12-31');
      expect(currentIstMonth()).toBe('2026-12');
      expect(todayIst().toISOString()).toBe('2026-12-31T00:00:00.000Z');

      vi.setSystemTime(new Date('2026-12-31T18:30:00.000Z'));
      expect(todayIstString()).toBe('2027-01-01');
      expect(currentIstMonth()).toBe('2027-01');
      expect(todayIst().toISOString()).toBe('2027-01-01T00:00:00.000Z');
    });

    it('computes half-open [start, nextStart) IST day and month ranges including Dec 31 / Jan 1', () => {
      const decDay = istDayRange('2026-12-31');
      expect(decDay.start.toISOString()).toBe('2026-12-30T18:30:00.000Z');
      expect(decDay.nextStart.toISOString()).toBe('2026-12-31T18:30:00.000Z');

      const janMonth = istMonthRange('2027-01');
      expect(janMonth.start.toISOString()).toBe('2026-12-31T18:30:00.000Z');
      expect(janMonth.nextStart.toISOString()).toBe('2027-01-31T18:30:00.000Z');

      const decMonth = istMonthRange('2026-12');
      const paymentInstant = new Date('2026-12-31T18:40:00.000Z');

      expect(paymentInstant >= decMonth.start && paymentInstant < decMonth.nextStart).toBe(false);
      expect(paymentInstant >= janMonth.start && paymentInstant < janMonth.nextStart).toBe(true);

      const range = istRangeFromDates('2026-12-31', '2027-01-01');
      expect(range.start.toISOString()).toBe('2026-12-30T18:30:00.000Z');
      expect(range.nextStart.toISOString()).toBe('2027-01-01T18:30:00.000Z');
    });
  });
});
