import { describe, it, expect } from 'vitest';
import {
  computeBreakdown,
  computeLateDays
} from '../../../backend/src/services/chargeCalculator.js';

const settingsA = {
  mode: 'per_day',
  amount: 5000,
  graceDays: 3,
  maxCap: 50000,
  gstPercent: 18
};

const settingsB = {
  mode: 'fixed',
  amount: 20000,
  graceDays: 0,
  maxCap: 0,
  gstPercent: 0
};

const EMI = 534000;

describe('chargeCalculator', () => {
  describe('DB.md section 4 worked examples', () => {
    it('example 1: per_day capped at maxCap with GST', () => {
      const lateDays = computeLateDays('2026-11-05', '2026-12-18', settingsA.graceDays);
      const res = computeBreakdown({ emi: EMI, lateDays, settings: settingsA });
      expect(lateDays).toBe(40);
      expect(res.baseCharge).toBe(50000);
      expect(res.charges).toBe(50000);
      expect(res.gst).toBe(9000);
      expect(res.total).toBe(593000);
    });

    it('example 2: per_day below cap with GST', () => {
      const lateDays = computeLateDays('2026-12-10', '2026-12-18', settingsA.graceDays);
      const res = computeBreakdown({ emi: EMI, lateDays, settings: settingsA });
      expect(lateDays).toBe(5);
      expect(res.baseCharge).toBe(25000);
      expect(res.charges).toBe(25000);
      expect(res.gst).toBe(4500);
      expect(res.total).toBe(563500);
    });

    it('example 3: within grace period yields zero charges and GST', () => {
      const lateDays = computeLateDays('2026-12-16', '2026-12-18', settingsA.graceDays);
      const res = computeBreakdown({ emi: EMI, lateDays, settings: settingsA });
      expect(lateDays).toBe(0);
      expect(res.charges).toBe(0);
      expect(res.gst).toBe(0);
      expect(res.total).toBe(534000);
    });

    it('example 4: fixed mode with 0 graceDays and 0 GST', () => {
      const lateDays = computeLateDays('2026-12-17', '2026-12-18', settingsB.graceDays);
      const res = computeBreakdown({ emi: EMI, lateDays, settings: settingsB });
      expect(lateDays).toBe(1);
      expect(res.charges).toBe(20000);
      expect(res.gst).toBe(0);
      expect(res.total).toBe(554000);
    });

    it('example 5: waive 30000 on capped example 1', () => {
      const lateDays = computeLateDays('2026-11-05', '2026-12-18', settingsA.graceDays);
      const res = computeBreakdown({
        emi: EMI,
        lateDays,
        settings: settingsA,
        adjustment: { type: 'waive', amount: 30000 }
      });
      expect(res.charges).toBe(20000);
      expect(res.gst).toBe(3600);
      expect(res.total).toBe(557600);
    });

    it('example 6: waive_all on example 1 clears charges and GST', () => {
      const lateDays = computeLateDays('2026-11-05', '2026-12-18', settingsA.graceDays);
      const res = computeBreakdown({
        emi: EMI,
        lateDays,
        settings: settingsA,
        adjustment: { type: 'waive_all' }
      });
      expect(res.charges).toBe(0);
      expect(res.gst).toBe(0);
      expect(res.total).toBe(534000);
    });

    it('example 7: add 10000 on zero-charge example 3 applies GST to adjustment', () => {
      const lateDays = computeLateDays('2026-12-16', '2026-12-18', settingsA.graceDays);
      const res = computeBreakdown({
        emi: EMI,
        lateDays,
        settings: settingsA,
        adjustment: { type: 'add', amount: 10000 }
      });
      expect(res.charges).toBe(10000);
      expect(res.gst).toBe(1800);
      expect(res.total).toBe(545800);
    });
  });

  describe('grace days, caps, adjustments, GST rounding, and integer safety', () => {
    it('returns lateDays 0 on the due date itself and on the last grace day, 1 the next day', () => {
      expect(computeLateDays('2026-12-10', '2026-12-10', 3)).toBe(0);
      expect(computeLateDays('2026-12-10', '2026-12-13', 3)).toBe(0);
      expect(computeLateDays('2026-12-10', '2026-12-14', 3)).toBe(1);
    });

    it('treats maxCap = 0 in per_day mode as uncapped', () => {
      const res = computeBreakdown({
        emi: EMI,
        lateDays: 100,
        settings: { mode: 'per_day', amount: 5000, graceDays: 0, maxCap: 0, gstPercent: 0 }
      });
      expect(res.baseCharge).toBe(500000);
      expect(res.charges).toBe(500000);
      expect(res.total).toBe(EMI + 500000);
    });

    it('ignores maxCap in fixed mode', () => {
      const res = computeBreakdown({
        emi: EMI,
        lateDays: 10,
        settings: { mode: 'fixed', amount: 40000, graceDays: 0, maxCap: 10000, gstPercent: 0 }
      });
      expect(res.baseCharge).toBe(40000);
      expect(res.charges).toBe(40000);
      expect(res.total).toBe(EMI + 40000);
    });

    it('clamps waive larger than baseCharge to 0', () => {
      const res = computeBreakdown({
        emi: EMI,
        lateDays: 2,
        settings: settingsA,
        adjustment: { type: 'waive', amount: 999999 }
      });
      expect(res.charges).toBe(0);
      expect(res.gst).toBe(0);
      expect(res.total).toBe(EMI);
    });

    it('uses half-up rounding on .5 paise GST results and handles gst 0', () => {
      // 25 paise * 18% = 4.5 paise -> rounds half-up to 5
      const halfUp1 = computeBreakdown({
        emi: EMI,
        lateDays: 1,
        settings: { mode: 'fixed', amount: 25, graceDays: 0, maxCap: 0, gstPercent: 18 }
      });
      expect(halfUp1.gst).toBe(5);

      // 125 paise * 10% = 12.5 paise -> rounds half-up to 13
      const halfUp2 = computeBreakdown({
        emi: EMI,
        lateDays: 1,
        settings: { mode: 'fixed', amount: 125, graceDays: 0, maxCap: 0, gstPercent: 10 }
      });
      expect(halfUp2.gst).toBe(13);

      // 100 paise * 12.50% = 12.5 paise -> rounds half-up to 13
      const halfUp3 = computeBreakdown({
        emi: EMI,
        lateDays: 1,
        settings: { mode: 'fixed', amount: 100, graceDays: 0, maxCap: 0, gstPercent: 12.5 }
      });
      expect(halfUp3.gst).toBe(13);

      const zeroGst = computeBreakdown({
        emi: EMI,
        lateDays: 5,
        settings: { mode: 'per_day', amount: 5000, graceDays: 0, maxCap: 0, gstPercent: 0 }
      });
      expect(zeroGst.gst).toBe(0);
    });

    it('handles very large late days and always keeps every output field an integer', () => {
      const res = computeBreakdown({
        emi: EMI,
        lateDays: 100000,
        settings: { mode: 'per_day', amount: 5000, graceDays: 0, maxCap: 0, gstPercent: 18.25 }
      });
      expect(Number.isInteger(res.baseCharge)).toBe(true);
      expect(Number.isInteger(res.charges)).toBe(true);
      expect(Number.isInteger(res.gst)).toBe(true);
      expect(Number.isInteger(res.total)).toBe(true);
    });
  });
});
