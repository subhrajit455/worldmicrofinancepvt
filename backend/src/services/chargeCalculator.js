import { daysBetweenUtc } from '../utils/dates.js';

function percentToBasisPoints(gstPercent) {
  if (gstPercent === null || gstPercent === undefined || gstPercent === 0) {
    return 0;
  }
  const raw = String(gstPercent).trim();
  if (!/^\d+(?:\.\d{1,2})?$/.test(raw)) {
    return 0;
  }
  const [wholePart, fracPart = ''] = raw.split('.');
  const whole = Number.parseInt(wholePart, 10);
  const frac = Number.parseInt((fracPart + '00').slice(0, 2), 10);
  return whole * 100 + frac;
}

export function computeLateDays(dueDate, today, graceDays = 0) {
  const daysBetween = daysBetweenUtc(dueDate, today);
  return Math.max(0, daysBetween - graceDays);
}

export function computeBreakdown({ emi, lateDays, settings, adjustment = null }) {
  const safeLateDays = Math.max(0, lateDays);
  let baseCharge = 0;

  if (settings.mode === 'per_day') {
    const raw = settings.amount * safeLateDays;
    baseCharge = settings.maxCap > 0 ? Math.min(settings.maxCap, raw) : raw;
  } else {
    baseCharge = safeLateDays > 0 ? settings.amount : 0;
  }

  let adjusted = baseCharge;
  if (adjustment && adjustment.type) {
    if (adjustment.type === 'add') {
      adjusted = baseCharge + (adjustment.amount || 0);
    } else if (adjustment.type === 'waive') {
      adjusted = Math.max(0, baseCharge - (adjustment.amount || 0));
    } else if (adjustment.type === 'waive_all') {
      adjusted = 0;
    }
  }

  const gstBps = percentToBasisPoints(settings.gstPercent);
  const gst =
    gstBps > 0 && adjusted > 0
      ? Math.floor((adjusted * gstBps + 5000) / 10000)
      : 0;

  const total = emi + adjusted + gst;

  return {
    emi,
    lateDays: safeLateDays,
    baseCharge,
    adjustment: adjustment || null,
    charges: adjusted,
    gst,
    total
  };
}
