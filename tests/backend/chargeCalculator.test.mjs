import assert from 'node:assert/strict';
import { computeBreakdown, computeLateDays } from '../../backend/src/services/chargeCalculator.js';
import { getDueDateForMonth } from '../../backend/src/utils/dates.js';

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

const emi = 534000;

function check(dueDate, today, settings, adjustment, expected) {
  const graceDays = settings.graceDays;
  const lateDays = computeLateDays(dueDate, today, graceDays);
  const result = computeBreakdown({ emi, lateDays, settings, adjustment });
  assert.equal(result.lateDays, expected.lateDays);
  assert.equal(result.charges, expected.charges);
  assert.equal(result.gst, expected.gst);
  assert.equal(result.total, expected.total);
}

check('2026-11-05', '2026-12-18', settingsA, null, {
  lateDays: 40,
  charges: 50000,
  gst: 9000,
  total: 593000
});

check('2026-12-10', '2026-12-18', settingsA, null, {
  lateDays: 5,
  charges: 25000,
  gst: 4500,
  total: 563500
});

check('2026-12-16', '2026-12-18', settingsA, null, {
  lateDays: 0,
  charges: 0,
  gst: 0,
  total: 534000
});

check('2026-12-17', '2026-12-18', settingsB, null, {
  lateDays: 1,
  charges: 20000,
  gst: 0,
  total: 554000
});

check('2026-11-05', '2026-12-18', settingsA, {
  type: 'waive',
  amount: 30000
}, {
  lateDays: 40,
  charges: 20000,
  gst: 3600,
  total: 557600
});

check('2026-11-05', '2026-12-18', settingsA, {
  type: 'waive_all'
}, {
  lateDays: 40,
  charges: 0,
  gst: 0,
  total: 534000
});

check('2026-12-16', '2026-12-18', settingsA, {
  type: 'add',
  amount: 10000
}, {
  lateDays: 0,
  charges: 10000,
  gst: 1800,
  total: 545800
});

const scheduleA = getDueDateForMonth({
  loanStartDate: '2026-01-05',
  emiDueDay: 5,
  durationMonths: 24
}, '2026-02');
assert.equal(scheduleA.toISOString().slice(0, 10), '2026-02-05');

const scheduleB = getDueDateForMonth({
  loanStartDate: '2026-01-05',
  emiDueDay: 20,
  durationMonths: 24
}, '2026-01');
assert.equal(scheduleB.toISOString().slice(0, 10), '2026-01-20');

console.log('Charge calculator and EMI schedule checks passed.');
