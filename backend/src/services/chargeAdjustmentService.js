import { MonthlyEmi } from '../models/MonthlyEmi.js';
import { AppError } from '../utils/appError.js';
import { logActivity } from './activityLogger.js';
import { computeBreakdown } from './chargeCalculator.js';

export async function adjustCharge({ emiId, type, amount, reason, actor, req }) {
  const existing = await MonthlyEmi.findById(emiId).lean();
  if (!existing) {
    throw new AppError(404, 'NOT_FOUND', 'EMI record not found');
  }
  if (existing.status === 'paid') {
    throw new AppError(
      400,
      'PAID_LOCKED',
      'Cannot adjust charges on a paid EMI'
    );
  }
  if (existing.status !== 'failed' && existing.status !== 'pending') {
    throw new AppError(
      400,
      'VALIDATION_ERROR',
      'Charges can only be adjusted on failed or pending EMIs'
    );
  }

  const nextAdjustment = {
    type,
    ...(type !== 'waive_all' ? { amount } : {}),
    reason: reason.trim(),
    by: actor._id,
    at: new Date()
  };

  const updated = await MonthlyEmi.findOneAndUpdate(
    { _id: emiId, status: { $ne: 'paid' } },
    { $set: { adjustment: nextAdjustment } },
    { new: true }
  ).lean();

  if (!updated) {
    throw new AppError(
      409,
      'CONFLICT',
      'This EMI was marked as paid by someone else. Refresh and try again.'
    );
  }

  await logActivity({
    actor,
    action: 'charge.adjust',
    entity: 'emi',
    entityId: existing._id,
    before: { adjustment: existing.adjustment || null },
    after: { adjustment: nextAdjustment },
    reason: reason.trim(),
    req
  });

  return updated;
}

export async function removeAdjustment({ emiId, reason, actor, req }) {
  const existing = await MonthlyEmi.findById(emiId).lean();
  if (!existing) {
    throw new AppError(404, 'NOT_FOUND', 'EMI record not found');
  }
  if (existing.status === 'paid') {
    throw new AppError(
      400,
      'PAID_LOCKED',
      'Cannot remove charge adjustment on a paid EMI'
    );
  }
  if (existing.status !== 'failed' && existing.status !== 'pending') {
    throw new AppError(
      400,
      'VALIDATION_ERROR',
      'Charges can only be adjusted on failed or pending EMIs'
    );
  }
  if (!existing.adjustment) {
    throw new AppError(
      400,
      'VALIDATION_ERROR',
      'This EMI has no charge adjustment to remove'
    );
  }

  const updated = await MonthlyEmi.findOneAndUpdate(
    { _id: emiId, status: { $ne: 'paid' } },
    { $unset: { adjustment: 1 } },
    { new: true }
  ).lean();

  if (!updated) {
    throw new AppError(
      409,
      'CONFLICT',
      'This EMI was marked as paid by someone else. Refresh and try again.'
    );
  }

  await logActivity({
    actor,
    action: 'charge.adjust_remove',
    entity: 'emi',
    entityId: existing._id,
    before: { adjustment: existing.adjustment },
    after: { adjustment: null },
    reason: reason.trim(),
    req
  });

  return updated;
}

export function previewCharge({ settings, emiAmount, lateDays, adjustment = null }) {
  return computeBreakdown({
    emi: emiAmount,
    lateDays,
    settings,
    adjustment
  });
}
