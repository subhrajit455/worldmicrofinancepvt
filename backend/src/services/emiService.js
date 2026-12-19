import { Customer } from '../models/Customer.js';
import { MonthlyEmi } from '../models/MonthlyEmi.js';
import { AppError } from '../utils/appError.js';
import {
  currentIstMonth,
  formatUtcDate,
  getDueDateForMonth,
  todayIst,
  todayIstString
} from '../utils/dates.js';
import { logActivity, logMany } from './activityLogger.js';
import { computeBreakdown, computeLateDays } from './chargeCalculator.js';
import { getSettings } from './chargeSettingsService.js';

function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function formatEmiItem(emiDoc, customerInfo, { today, settings }) {
  let dueDateStr =
    emiDoc.dueDate instanceof Date
      ? formatUtcDate(emiDoc.dueDate)
      : emiDoc.dueDate
        ? String(emiDoc.dueDate).slice(0, 10)
        : '';
  if (!dueDateStr && customerInfo) {
    const scheduledDueDate = getDueDateForMonth(customerInfo, emiDoc.month);
    if (scheduledDueDate) {
      dueDateStr = formatUtcDate(scheduledDueDate);
    }
  }

  const item = {
    id: String(emiDoc._id),
    customerId: String(customerInfo?._id || emiDoc.customerId),
    customerName: customerInfo?.name || '',
    customerActive: customerInfo?.isActive !== false,
    loanNumber: emiDoc.loanNumber,
    phone: customerInfo?.phone || '',
    month: emiDoc.month,
    dueDate: dueDateStr,
    emi: emiDoc.amount,
    status: emiDoc.status,
    paidAt: emiDoc.paidAt || null,
    paidVia: emiDoc.paidVia || null,
    adjustment: emiDoc.adjustment || null
  };

  if (emiDoc.status === 'failed') {
    const lateDays = computeLateDays(dueDateStr, today, settings.graceDays);
    const breakdown = computeBreakdown({
      emi: emiDoc.amount,
      lateDays,
      settings,
      adjustment: emiDoc.adjustment || null
    });
    item.lateDays = breakdown.lateDays;
    item.charges = breakdown.charges;
    item.gst = breakdown.gst;
    item.total = breakdown.total;
  }

  return item;
}

export async function listEmis({ month, status, q, page, limit }) {
  const baseFilter = { month };

  if (q && q.trim()) {
    const trimmed = q.trim();
    const escaped = escapeRegex(trimmed);
    const digitsOnly = trimmed.replace(/[\s-]+/g, '');
    const customerOr = [{ name: new RegExp(escaped, 'i') }];
    if (digitsOnly) {
      customerOr.push({ phone: new RegExp(`^${escapeRegex(digitsOnly)}`) });
    }

    const matchedCustomers = await Customer.find({ $or: customerOr })
      .select('_id')
      .limit(1000)
      .lean();
    const matchedIds = matchedCustomers.map((c) => c._id);

    const emiOr = [{ loanNumber: new RegExp(`^${escaped}`, 'i') }];
    if (matchedIds.length > 0) {
      emiOr.push({ customerId: { $in: matchedIds } });
    }
    baseFilter.$or = emiOr;
  }

  const listFilter = status ? { ...baseFilter, status } : baseFilter;
  const skip = (page - 1) * limit;

  const [countRows, rows, total, settings] = await Promise.all([
    MonthlyEmi.aggregate([
      { $match: baseFilter },
      { $group: { _id: '$status', count: { $sum: 1 } } }
    ]),
    MonthlyEmi.find(listFilter)
      .sort({ dueDate: 1, loanNumber: 1, _id: 1 })
      .skip(skip)
      .limit(limit)
      .populate(
        'customerId',
        'name phone isActive loanStartDate durationMonths emiDueDay emiAmount'
      )
      .lean(),
    MonthlyEmi.countDocuments(listFilter),
    getSettings()
  ]);

  const counts = { paid: 0, failed: 0, pending: 0 };
  for (const row of countRows) {
    if (row._id in counts) {
      counts[row._id] = row.count;
    }
  }

  const today = todayIst();
  const asOf = todayIstString();
  const items = rows.map((row) =>
    formatEmiItem(row, row.customerId, { today, settings })
  );

  return {
    asOf,
    counts,
    items,
    page,
    limit,
    total
  };
}

export async function generateEmis({ month, actor, req }) {
  if (month > currentIstMonth()) {
    throw new AppError(
      400,
      'VALIDATION_ERROR',
      'Cannot generate EMI rows for a future month'
    );
  }

  const activeCustomers = await Customer.find({ isActive: true })
    .select('_id loanNumber loanStartDate durationMonths emiAmount emiDueDay')
    .lean();

  const docs = [];
  for (const customer of activeCustomers) {
    const dueDate = getDueDateForMonth(customer, month);
    if (!dueDate) {
      continue;
    }
    docs.push({
      customerId: customer._id,
      loanNumber: customer.loanNumber,
      month,
      dueDate,
      amount: customer.emiAmount,
      status: 'pending'
    });
  }

  let created = 0;
  if (docs.length > 0) {
    try {
      const inserted = await MonthlyEmi.insertMany(docs, { ordered: false });
      created = inserted.length;
    } catch (err) {
      const writeErrors = Array.isArray(err?.writeErrors) ? err.writeErrors : [];
      const nonDuplicate = writeErrors.find((e) => e.code !== 11000);
      if (nonDuplicate || (writeErrors.length === 0 && err?.code !== 11000)) {
        throw err;
      }
      created = docs.length - writeErrors.length;
    }
  }

  const existing = docs.length - created;

  await logActivity({
    actor,
    action: 'emi.generate',
    entity: 'emi',
    after: { month, created, existing },
    req
  });

  return { month, created, existing };
}

export async function updateEmiStatus({ id, status, reason, actor, req }) {
  const existing = await MonthlyEmi.findById(id).populate(
    'customerId',
    'name phone isActive'
  );
  if (!existing) {
    throw new AppError(404, 'NOT_FOUND', 'EMI record not found');
  }

  if (existing.status === status) {
    throw new AppError(
      400,
      'VALIDATION_ERROR',
      `EMI is already marked as ${status}`
    );
  }

  const trimmedReason = reason ? reason.trim() : '';

  if (existing.status === 'paid' && existing.paidVia === 'razorpay') {
    if (actor.role !== 'superadmin') {
      throw new AppError(
        403,
        'PAID_LOCKED',
        'EMIs paid via Razorpay can only be modified by a SuperAdmin'
      );
    }
    if (trimmedReason.length < 5) {
      throw new AppError(
        400,
        'VALIDATION_ERROR',
        'A reason (at least 5 characters) is required to override a Razorpay-paid EMI'
      );
    }
  }

  if (status === 'paid' && trimmedReason.length < 5) {
    throw new AppError(
      400,
      'VALIDATION_ERROR',
      'A reason (at least 5 characters) is required when marking an EMI as paid'
    );
  }

  if (existing.status === 'paid' && trimmedReason.length < 5) {
    throw new AppError(
      400,
      'VALIDATION_ERROR',
      'A reason (at least 5 characters) is required when changing an EMI away from paid'
    );
  }

  const now = new Date();
  const updateOps = {
    $set: {
      status,
      statusUpdatedBy: actor._id,
      statusUpdatedAt: now
    }
  };

  if (status === 'paid') {
    updateOps.$set.paidAt = now;
    updateOps.$set.paidVia = 'manual';
  } else if (existing.status === 'paid') {
    updateOps.$unset = {
      paidAt: 1,
      paidVia: 1,
      paymentId: 1
    };
  }

  const updated = await MonthlyEmi.findOneAndUpdate(
    { _id: existing._id, status: existing.status },
    updateOps,
    { new: true }
  )
    .populate('customerId', 'name phone isActive')
    .lean();

  if (!updated) {
    throw new AppError(
      409,
      'CONFLICT',
      'This EMI was changed by someone else. Refresh and try again.'
    );
  }

  await logActivity({
    actor,
    action: 'emi.status_change',
    entity: 'emi',
    entityId: existing._id,
    before: { status: existing.status },
    after: { status },
    reason: trimmedReason || undefined,
    req
  });

  const settings = await getSettings();
  return formatEmiItem(updated, updated.customerId, {
    today: todayIst(),
    settings
  });
}

export async function bulkUpdateEmiStatus({ ids, status, actor, req }) {
  const uniqueIds = Array.from(new Set(ids));
  const foundRows = await MonthlyEmi.find({ _id: { $in: uniqueIds } })
    .select('_id status')
    .lean();
  const rowMap = new Map(foundRows.map((row) => [String(row._id), row]));
  const skipped = [];
  const toUpdate = [];
  const now = new Date();

  for (const id of uniqueIds) {
    const row = rowMap.get(id);
    if (!row) {
      skipped.push({ id, reason: 'Not found' });
    } else if (row.status === 'paid') {
      skipped.push({ id, reason: 'Already paid' });
    } else if (row.status === status) {
      skipped.push({ id, reason: `Already ${status}` });
    } else {
      toUpdate.push({ id, prevStatus: row.status });
    }
  }

  if (toUpdate.length === 0) {
    return { updated: 0, skipped };
  }

  const ops = toUpdate.map(({ id }) => ({
    updateOne: {
      filter: { _id: id, status: { $ne: 'paid', $nin: [status] } },
      update: {
        $set: {
          status,
          statusUpdatedBy: actor._id,
          statusUpdatedAt: now
        }
      }
    }
  }));

  const result = await MonthlyEmi.bulkWrite(ops, { ordered: false });
  const updatedCount =
    Number(result?.matchedCount ?? result?.modifiedCount ?? toUpdate.length);

  await logMany(
    toUpdate.map(({ id, prevStatus }) => ({
      actor,
      action: 'emi.status_change',
      entity: 'emi',
      entityId: id,
      before: { status: prevStatus },
      after: { status },
      req
    }))
  );

  return {
    updated: updatedCount,
    skipped
  };
}
