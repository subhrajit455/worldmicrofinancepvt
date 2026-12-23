import mongoose from 'mongoose';
import { Customer } from '../models/Customer.js';
import { MonthlyEmi } from '../models/MonthlyEmi.js';
import { OtpSession } from '../models/OtpSession.js';
import { Payment } from '../models/Payment.js';
import { AppError } from '../utils/appError.js';
import {
  formatUtcDate,
  getScheduledMonths,
  todayIst,
  todayIstString
} from '../utils/dates.js';
import { logActivity } from './activityLogger.js';
import { computeBreakdown, computeLateDays } from './chargeCalculator.js';
import { getSettings } from './chargeSettingsService.js';
import { formatEmiItem } from './emiService.js';
import { createDueRowsForCustomer } from './emiScheduleService.js';

function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function serializeComparable(customer, field) {
  const value = customer[field];
  if (field === 'loanStartDate' && value instanceof Date) {
    return formatUtcDate(value);
  }
  return value;
}

function computeLoanStatus({
  isActive,
  durationMonths,
  paidCount,
  failedCount,
  pendingCount
}) {
  if (!isActive) {
    return 'inactive';
  }
  if (paidCount >= durationMonths && failedCount === 0 && pendingCount === 0) {
    return 'closed';
  }
  return 'active';
}

async function attachCustomerSummaries(items) {
  if (items.length === 0) {
    return [];
  }

  const customerIds = items.map((c) => c._id);
  const [emis, settings] = await Promise.all([
    MonthlyEmi.find({ customerId: { $in: customerIds } })
      .select('customerId status amount dueDate adjustment')
      .lean(),
    getSettings()
  ]);

  const today = todayIst();
  const summaryByCustomerId = new Map();

  for (const emiDoc of emis) {
    const key = String(emiDoc.customerId);
    const prev = summaryByCustomerId.get(key) || {
      paidCount: 0,
      failedCount: 0,
      pendingCount: 0,
      dueAmount: 0
    };

    if (emiDoc.status === 'paid') {
      prev.paidCount += 1;
    } else if (emiDoc.status === 'pending') {
      prev.pendingCount += 1;
    } else if (emiDoc.status === 'failed') {
      prev.failedCount += 1;
      const dueDateStr = formatUtcDate(emiDoc.dueDate);
      const lateDays = computeLateDays(dueDateStr, today, settings.graceDays);
      const breakdown = computeBreakdown({
        emi: emiDoc.amount,
        lateDays,
        settings,
        adjustment: emiDoc.adjustment || null
      });
      prev.dueAmount += breakdown.total;
    }

    summaryByCustomerId.set(key, prev);
  }

  return items.map((item) => {
    const plain = item.toJSON();
    const summary = summaryByCustomerId.get(plain.id) || {
      paidCount: 0,
      failedCount: 0,
      pendingCount: 0,
      dueAmount: 0
    };
    return {
      ...plain,
      failedCount: summary.failedCount,
      dueAmount: summary.dueAmount,
      loanStatus: computeLoanStatus({
        isActive: plain.isActive,
        durationMonths: plain.durationMonths,
        paidCount: summary.paidCount,
        failedCount: summary.failedCount,
        pendingCount: summary.pendingCount
      })
    };
  });
}

export async function listCustomers({ q, isActive, loanStatus, page, limit }) {
  const filter = {};
  if (q) {
    const trimmed = q.trim();
    const escaped = escapeRegex(trimmed);
    const digitsOnly = trimmed.replace(/[\s-]+/g, '');
    const orClauses = [
      { loanNumber: new RegExp(`^${escaped}`, 'i') },
      { name: new RegExp(escaped, 'i') }
    ];
    if (digitsOnly) {
      orClauses.push({ phone: new RegExp(`^${escapeRegex(digitsOnly)}`) });
    }
    filter.$or = orClauses;
  }

  if (typeof isActive === 'boolean') {
    filter.isActive = isActive;
  }

  if (loanStatus === 'inactive') {
    if (isActive === true) {
      return { items: [], page, limit, total: 0 };
    }
    filter.isActive = false;
  } else if (loanStatus === 'active' || loanStatus === 'closed') {
    if (isActive === false) {
      return { items: [], page, limit, total: 0 };
    }
    filter.isActive = true;
  }

  const skip = (page - 1) * limit;

  if (loanStatus === 'active' || loanStatus === 'closed') {
    const [aggResult] = await Customer.aggregate([
      { $match: filter },
      {
        $lookup: {
          from: 'monthlyemis',
          let: { cid: '$_id' },
          pipeline: [
            { $match: { $expr: { $eq: ['$customerId', '$$cid'] } } },
            { $group: { _id: '$status', count: { $sum: 1 } } }
          ],
          as: '_emiCounts'
        }
      },
      {
        $addFields: {
          _paidCount: {
            $let: {
              vars: {
                m: {
                  $arrayElemAt: [
                    {
                      $filter: {
                        input: '$_emiCounts',
                        cond: { $eq: ['$$this._id', 'paid'] }
                      }
                    },
                    0
                  ]
                }
              },
              in: { $ifNull: ['$$m.count', 0] }
            }
          },
          _failedCount: {
            $let: {
              vars: {
                m: {
                  $arrayElemAt: [
                    {
                      $filter: {
                        input: '$_emiCounts',
                        cond: { $eq: ['$$this._id', 'failed'] }
                      }
                    },
                    0
                  ]
                }
              },
              in: { $ifNull: ['$$m.count', 0] }
            }
          },
          _pendingCount: {
            $let: {
              vars: {
                m: {
                  $arrayElemAt: [
                    {
                      $filter: {
                        input: '$_emiCounts',
                        cond: { $eq: ['$$this._id', 'pending'] }
                      }
                    },
                    0
                  ]
                }
              },
              in: { $ifNull: ['$$m.count', 0] }
            }
          }
        }
      },
      {
        $addFields: {
          _isClosed: {
            $and: [
              { $gte: ['$_paidCount', '$durationMonths'] },
              { $eq: ['$_failedCount', 0] },
              { $eq: ['$_pendingCount', 0] }
            ]
          }
        }
      },
      { $match: { _isClosed: loanStatus === 'closed' } },
      {
        $facet: {
          rows: [
            { $sort: { createdAt: -1 } },
            { $skip: skip },
            { $limit: limit },
            { $project: { _id: 1 } }
          ],
          meta: [{ $count: 'total' }]
        }
      }
    ]);

    const matchedIds = (aggResult?.rows || []).map((r) => r._id);
    const total = aggResult?.meta?.[0]?.total || 0;
    const docs =
      matchedIds.length > 0
        ? await Customer.find({ _id: { $in: matchedIds } }).sort({ createdAt: -1 })
        : [];
    const hydrated = await attachCustomerSummaries(docs);
    return { items: hydrated, page, limit, total };
  }

  const [items, total] = await Promise.all([
    Customer.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit),
    Customer.countDocuments(filter)
  ]);

  const hydrated = await attachCustomerSummaries(items);
  return {
    items: hydrated,
    page,
    limit,
    total
  };
}

export async function getCustomerById(id) {
  const customer = await Customer.findById(id);
  if (!customer) {
    throw new AppError(404, 'NOT_FOUND', 'Customer not found');
  }

  const [emis, settings] = await Promise.all([
    MonthlyEmi.find({ customerId: customer._id })
      .sort({ month: -1, dueDate: -1 })
      .lean(),
    getSettings()
  ]);

  const paymentIds = emis
    .map((emi) => emi.paymentId)
    .filter(Boolean);
  const receiptByPaymentId = new Map();

  if (paymentIds.length > 0 && mongoose.connection.db) {
    const paymentDocs = await mongoose.connection.db
      .collection('payments')
      .find({ _id: { $in: paymentIds } })
      .project({ _id: 1, receiptNo: 1 })
      .toArray();
    for (const p of paymentDocs) {
      receiptByPaymentId.set(String(p._id), p.receiptNo || null);
    }
  }

  const today = todayIst();
  const todayStr = todayIstString();
  const customerPlain = customer.toJSON();
  const customerInfo = {
    _id: customer._id,
    name: customer.name,
    phone: customer.phone,
    isActive: customer.isActive
  };

  const formattedEmis = emis.map((emi) => ({
    ...formatEmiItem(emi, customerInfo, { today, settings }),
    receiptNo: emi.paymentId
      ? receiptByPaymentId.get(String(emi.paymentId)) || null
      : null
  }));

  const emiByMonth = new Map(formattedEmis.map((emi) => [emi.month, emi]));
  const scheduled = getScheduledMonths(customer);

  const progress = {
    totalMonths: customer.durationMonths,
    paid: 0,
    failed: 0,
    pending: 0,
    upcoming: 0,
    missing: 0
  };

  const schedule = scheduled.map((entry) => {
    const dueDateStr = formatUtcDate(entry.dueDate);
    const existing = emiByMonth.get(entry.month);

    if (existing) {
      if (existing.status === 'paid') progress.paid += 1;
      else if (existing.status === 'failed') progress.failed += 1;
      else if (existing.status === 'pending') progress.pending += 1;

      return {
        month: entry.month,
        dueDate: existing.dueDate,
        emi: existing.emi,
        emiId: existing.id,
        status: existing.status,
        paidAt: existing.paidAt,
        paidVia: existing.paidVia,
        receiptNo: existing.receiptNo,
        adjustment: existing.adjustment,
        lateDays: existing.lateDays,
        charges: existing.charges,
        gst: existing.gst,
        total: existing.total,
        state: 'created'
      };
    }

    const isMissing = dueDateStr <= todayStr;
    if (isMissing) {
      progress.missing += 1;
    } else {
      progress.upcoming += 1;
    }

    return {
      month: entry.month,
      dueDate: dueDateStr,
      emi: customer.emiAmount,
      emiId: null,
      status: null,
      paidAt: null,
      paidVia: null,
      receiptNo: null,
      state: isMissing ? 'missing' : 'upcoming'
    };
  });

  const loanStatus = computeLoanStatus({
    isActive: customer.isActive,
    durationMonths: customer.durationMonths,
    paidCount: progress.paid,
    failedCount: progress.failed,
    pendingCount: progress.pending
  });

  return {
    ...customerPlain,
    loanStatus,
    progress,
    schedule,
    emis: formattedEmis
  };
}

export async function getCustomerBreakdown(id) {
  const customer = await Customer.findById(id).lean();
  if (!customer) {
    throw new AppError(404, 'NOT_FOUND', 'Customer not found');
  }

  const [failedEmis, settings] = await Promise.all([
    MonthlyEmi.find({ customerId: customer._id, status: 'failed' })
      .sort({ dueDate: 1 })
      .lean(),
    getSettings()
  ]);

  const today = todayIst();
  const asOf = todayIstString();
  const totals = { emi: 0, charges: 0, gst: 0, total: 0 };

  const items = failedEmis.map((emiDoc) => {
    const dueDateStr = formatUtcDate(emiDoc.dueDate);
    const lateDays = computeLateDays(dueDateStr, today, settings.graceDays);
    const breakdown = computeBreakdown({
      emi: emiDoc.amount,
      lateDays,
      settings,
      adjustment: emiDoc.adjustment || null
    });

    totals.emi += breakdown.emi;
    totals.charges += breakdown.charges;
    totals.gst += breakdown.gst;
    totals.total += breakdown.total;

    return {
      emiId: String(emiDoc._id),
      month: emiDoc.month,
      dueDate: dueDateStr,
      adjustment: emiDoc.adjustment || null,
      ...breakdown
    };
  });

  return {
    asOf,
    items,
    totals
  };
}

export async function createCustomer({ data, actor, req }) {
  const existing = await Customer.exists({ loanNumber: data.loanNumber });
  if (existing) {
    throw new AppError(409, 'CONFLICT', 'A customer with this loan number already exists');
  }

  let created;
  try {
    created = await Customer.create({
      ...data,
      isActive: true,
      createdBy: actor._id
    });
  } catch (err) {
    if (err?.code === 11000) {
      throw new AppError(409, 'CONFLICT', 'A customer with this loan number already exists');
    }
    throw err;
  }

  const payload = created.toJSON();
  await createDueRowsForCustomer(created);

  await logActivity({
    actor,
    action: 'customer.create',
    entity: 'customer',
    entityId: created._id,
    after: payload,
    req
  });

  return payload;
}

export async function updateCustomer({ id, data, actor, req }) {
  const target = await Customer.findById(id);
  if (!target) {
    throw new AppError(404, 'NOT_FOUND', 'Customer not found');
  }

  const changedBefore = {};
  const changedAfter = {};
  const editableFields = [
    'name',
    'phone',
    'email',
    'loanStartDate',
    'durationMonths',
    'emiAmount',
    'emiDueDay'
  ];

  for (const field of editableFields) {
    if (data[field] === undefined) {
      continue;
    }
    const prevVal = serializeComparable(target, field);
    const nextVal =
      field === 'loanStartDate' && data[field] instanceof Date
        ? formatUtcDate(data[field])
        : data[field];

    if (prevVal !== nextVal) {
      changedBefore[field] = prevVal;
      changedAfter[field] = nextVal;
      target[field] = data[field];
    }
  }

  const scheduleLockedFields = ['loanStartDate', 'durationMonths', 'emiDueDay'];
  const touchesSchedule = scheduleLockedFields.some(
    (field) => field in changedAfter
  );
  if (touchesSchedule) {
    const hasEmis = await MonthlyEmi.exists({ customerId: target._id });
    if (hasEmis) {
      throw new AppError(
        400,
        'VALIDATION_ERROR',
        'The loan schedule cannot be changed because EMI records already exist. Contact support.'
      );
    }
  }

  const prevActive = target.isActive;
  const activeChanged =
    data.isActive !== undefined && data.isActive !== prevActive;

  if (activeChanged) {
    target.isActive = data.isActive;
  }

  await target.save();

  if (activeChanged && data.isActive === true) {
    await createDueRowsForCustomer(target);
  }

  if (Object.keys(changedAfter).length > 0) {
    await logActivity({
      actor,
      action: 'customer.update',
      entity: 'customer',
      entityId: target._id,
      before: changedBefore,
      after: changedAfter,
      req
    });
  }

  if (activeChanged) {
    await logActivity({
      actor,
      action: data.isActive ? 'customer.activate' : 'customer.deactivate',
      entity: 'customer',
      entityId: target._id,
      before: { isActive: prevActive },
      after: { isActive: data.isActive },
      req
    });
  }

  return target.toJSON();
}

export async function deleteCustomer({ id, actor, req }) {
  const target = await Customer.findById(id);
  if (!target) {
    throw new AppError(404, 'NOT_FOUND', 'Customer not found');
  }

  const beforeSnapshot = target.toJSON();
  let deletedEmiCount = 0;

  const session = await mongoose.startSession();
  try {
    await session.withTransaction(async () => {
      const hasPayments = await Payment.exists({ customerId: target._id }).session(session);
      if (hasPayments) {
        throw new AppError(
          409,
          'CONFLICT',
          'This customer has payment records and cannot be deleted. Deactivate them instead.'
        );
      }

      const emiResult = await MonthlyEmi.deleteMany({ customerId: target._id }).session(session);
      deletedEmiCount = emiResult.deletedCount || 0;
      await OtpSession.deleteMany({ customerId: target._id }).session(session);
      await Customer.deleteOne({ _id: target._id }).session(session);
    });
  } finally {
    await session.endSession();
  }

  await logActivity({
    actor,
    action: 'customer.delete',
    entity: 'customer',
    entityId: target._id,
    before: beforeSnapshot,
    after: { deletedEmiCount },
    req
  });

  return {
    id: String(target._id),
    loanNumber: target.loanNumber,
    deletedEmiCount
  };
}
