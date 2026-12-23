import mongoose from 'mongoose';
import { Customer } from '../models/Customer.js';
import { MonthlyEmi } from '../models/MonthlyEmi.js';
import { AppError } from '../utils/appError.js';
import {
  currentIstMonth,
  daysBetweenUtc,
  formatUtcDate,
  getDueDateForMonth,
  getScheduledMonths,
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

export async function listEmis({
  month,
  year,
  monthNum,
  status,
  q,
  page,
  limit
}) {
  const baseFilter = {};
  if (month) {
    baseFilter.month = month;
  } else if (year && monthNum) {
    baseFilter.month = `${year}-${monthNum}`;
  } else if (year) {
    baseFilter.month = { $gte: `${year}-01`, $lte: `${year}-12` };
  } else if (monthNum) {
    baseFilter.month = new RegExp(`-${escapeRegex(monthNum)}$`);
  }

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

export async function listAwaitingUpdate({ q, month, customerId, page, limit }) {
  const today = todayIst();
  const asOf = todayIstString();
  const baseFilter = {
    status: 'pending',
    dueDate: { $lt: today }
  };

  if (month) {
    baseFilter.month = month;
  }

  let inactiveSet = null;

  if (q && q.trim()) {
    const trimmed = q.trim();
    const escaped = escapeRegex(trimmed);
    const digitsOnly = trimmed.replace(/[\s-]+/g, '');
    const customerOr = [
      { loanNumber: new RegExp(`^${escaped}`, 'i') },
      { name: new RegExp(escaped, 'i') }
    ];
    if (digitsOnly) {
      customerOr.push({ phone: new RegExp(`^${escapeRegex(digitsOnly)}`) });
    }

    const matched = await Customer.find({
      isActive: true,
      $or: customerOr
    })
      .select('_id')
      .limit(1000)
      .lean();

    baseFilter.customerId = { $in: matched.map((c) => c._id) };
  } else {
    const inactiveCustomers = await Customer.find({ isActive: false })
      .select('_id')
      .lean();
    if (inactiveCustomers.length > 0) {
      inactiveSet = new Set(inactiveCustomers.map((c) => String(c._id)));
      baseFilter.customerId = { $nin: inactiveCustomers.map((c) => c._id) };
    }
  }

  const listFilter = { ...baseFilter };
  if (customerId) {
    const targetObjectId = new mongoose.Types.ObjectId(customerId);
    if (baseFilter.customerId?.$in) {
      const narrowed = baseFilter.customerId.$in.filter(
        (cid) => String(cid) === String(targetObjectId)
      );
      listFilter.customerId = { $in: narrowed };
    } else if (inactiveSet && inactiveSet.has(String(customerId))) {
      listFilter.customerId = { $in: [] };
    } else {
      listFilter.customerId = targetObjectId;
    }
  }

  const skip = (page - 1) * limit;
  const [rows, total, customerSummaries] = await Promise.all([
    MonthlyEmi.find(listFilter)
      .sort({ dueDate: 1, loanNumber: 1, _id: 1 })
      .skip(skip)
      .limit(limit)
      .populate('customerId', 'name phone isActive')
      .lean(),
    MonthlyEmi.countDocuments(listFilter),
    MonthlyEmi.aggregate([
      { $match: baseFilter },
      { $sort: { dueDate: 1, month: 1 } },
      {
        $group: {
          _id: '$customerId',
          count: { $sum: 1 },
          totalEmi: { $sum: '$amount' },
          oldestMonth: { $first: '$month' },
          newestMonth: { $last: '$month' },
          oldestDueDate: { $first: '$dueDate' }
        }
      },
      { $sort: { oldestDueDate: 1, _id: 1 } },
      { $limit: 500 },
      {
        $lookup: {
          from: 'customers',
          localField: '_id',
          foreignField: '_id',
          as: 'customer'
        }
      },
      { $unwind: { path: '$customer', preserveNullAndEmptyArrays: false } },
      {
        $project: {
          _id: 0,
          id: { $toString: '$_id' },
          name: '$customer.name',
          loanNumber: '$customer.loanNumber',
          phone: '$customer.phone',
          count: 1,
          totalEmi: 1,
          oldestMonth: 1,
          newestMonth: 1
        }
      }
    ])
  ]);

  const items = rows.map((row) => {
    const dueDateStr = formatUtcDate(row.dueDate);
    return {
      id: String(row._id),
      customerId: String(row.customerId?._id || row.customerId),
      customerName: row.customerId?.name || '',
      loanNumber: row.loanNumber,
      phone: row.customerId?.phone || '',
      month: row.month,
      dueDate: dueDateStr,
      daysSinceDue: daysBetweenUtc(dueDateStr, today),
      emi: row.amount
    };
  });

  return {
    asOf,
    items,
    customers: customerSummaries,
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
  let existing = 0;
  if (docs.length > 0) {
    const existingDocs = await MonthlyEmi.find({
      month,
      customerId: { $in: docs.map((d) => d.customerId) }
    }).select('customerId').lean();
    const existingIds = new Set(existingDocs.map((d) => String(d.customerId)));
    const newDocs = docs.filter((d) => !existingIds.has(String(d.customerId)));
    existing = docs.length - newDocs.length;
    if (newDocs.length > 0) {
      const inserted = await MonthlyEmi.insertMany(newDocs, { ordered: false });
      created = inserted.length;
    }
  }

  await logActivity({
    actor,
    action: 'emi.generate',
    entity: 'emi',
    after: { month, created, existing },
    req
  });

  return { month, created, existing };
}

export async function updateEmiStatus({
  id,
  status,
  reason,
  actor,
  req,
  session = null,
  createdNew = false,
  skipLog = false
}) {
  const existing = await MonthlyEmi.findById(id)
    .session(session)
    .populate('customerId', 'name phone isActive');
  if (!existing) {
    throw new AppError(404, 'NOT_FOUND', 'EMI record not found');
  }

  if (!createdNew && existing.status === status) {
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
    { new: true, session }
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

  const beforeStatus = createdNew ? 'none' : existing.status;

  if (!skipLog) {
    await logActivity({
      actor,
      action: 'emi.status_change',
      entity: 'emi',
      entityId: existing._id,
      before: { status: beforeStatus },
      after: { status },
      reason: trimmedReason || undefined,
      req
    });
  }

  const settings = await getSettings();
  return formatEmiItem(updated, updated.customerId, {
    today: todayIst(),
    settings
  });
}

export async function bulkUpdateEmiStatus({
  ids,
  status,
  reason,
  expectedStatus,
  actor,
  req
}) {
  const uniqueIds = Array.from(new Set(ids));
  const trimmedReason = reason ? reason.trim() : '';

  const foundRows = await MonthlyEmi.find({ _id: { $in: uniqueIds } })
    .select('_id status paidVia')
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
      skipped.push({
        id,
        reason: row.paidVia === 'razorpay' ? 'Paid via Razorpay' : 'Already paid'
      });
    } else if (expectedStatus && row.status !== expectedStatus) {
      skipped.push({ id, reason: 'Changed by someone else. Refresh.' });
    } else if (row.status === status) {
      skipped.push({ id, reason: `Already ${status}` });
    } else {
      toUpdate.push({ id, prevStatus: row.status });
    }
  }

  if (toUpdate.length === 0) {
    return { updated: 0, skipped };
  }

  const setFields = {
    status,
    statusUpdatedBy: actor._id,
    statusUpdatedAt: now
  };
  if (status === 'paid') {
    setFields.paidVia = 'manual';
    setFields.paidAt = now;
  }

  const ops = toUpdate.map(({ id }) => ({
    updateOne: {
      filter: expectedStatus
        ? { _id: id, status: expectedStatus }
        : status === 'paid'
          ? { _id: id, status: { $in: ['pending', 'failed'] } }
          : { _id: id, status: { $ne: 'paid', $nin: [status] } },
      update: { $set: setFields }
    }
  }));

  const result = await MonthlyEmi.bulkWrite(ops, { ordered: false });
  const updatedCount = Number(
    result?.matchedCount ?? result?.modifiedCount ?? toUpdate.length
  );

  await logMany(
    toUpdate.map(({ id, prevStatus }) => ({
      actor,
      action: 'emi.status_change',
      entity: 'emi',
      entityId: id,
      before: { status: prevStatus },
      after: { status },
      reason: trimmedReason || undefined,
      req
    }))
  );

  return {
    updated: updatedCount,
    skipped
  };
}

export async function generateCustomerEmis({
  customerId,
  throughMonth,
  markEarlierPaid,
  actor,
  req
}) {
  const customer = await Customer.findById(customerId).lean();
  if (!customer) {
    throw new AppError(404, 'NOT_FOUND', 'Customer not found');
  }

  const schedule = getScheduledMonths(customer);
  if (schedule.length === 0) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Customer has no scheduled EMI months');
  }

  const currMonth = currentIstMonth();
  const firstMonth = schedule[0].month;
  const lastMonth = schedule[schedule.length - 1].month;

  if (firstMonth > currMonth) {
    throw new AppError(
      400,
      'VALIDATION_ERROR',
      'This customer has no scheduled EMI months up to the current month'
    );
  }

  const defaultThrough = lastMonth < currMonth ? lastMonth : currMonth;
  const effectiveThrough = throughMonth || defaultThrough;

  if (effectiveThrough > currMonth) {
    throw new AppError(
      400,
      'VALIDATION_ERROR',
      'throughMonth cannot be later than the current IST month'
    );
  }

  if (effectiveThrough < firstMonth) {
    throw new AppError(
      400,
      'VALIDATION_ERROR',
      'throughMonth cannot be earlier than the first scheduled month'
    );
  }

  if (!schedule.some((item) => item.month === effectiveThrough)) {
    throw new AppError(
      400,
      'VALIDATION_ERROR',
      'throughMonth must be a scheduled month for this customer'
    );
  }

  if (markEarlierPaid) {
    const { beforeMonth } = markEarlierPaid;
    if (beforeMonth > currMonth) {
      throw new AppError(
        400,
        'VALIDATION_ERROR',
        'beforeMonth cannot be later than the current IST month'
      );
    }
    if (beforeMonth > effectiveThrough) {
      throw new AppError(
        400,
        'VALIDATION_ERROR',
        'beforeMonth cannot be later than throughMonth'
      );
    }
    if (!schedule.some((item) => item.month === beforeMonth)) {
      throw new AppError(
        400,
        'VALIDATION_ERROR',
        'beforeMonth must be a scheduled month for this customer'
      );
    }
  }

  const targetEntries = schedule.filter((item) => item.month <= effectiveThrough);
  const existingDocs = await MonthlyEmi.find({
    customerId: customer._id,
    month: { $in: targetEntries.map((item) => item.month) }
  })
    .select('month')
    .lean();

  const existingSet = new Set(existingDocs.map((doc) => doc.month));
  const now = new Date();
  const docsToInsert = [];

  for (const entry of targetEntries) {
    if (existingSet.has(entry.month)) {
      continue;
    }

    const isEarlierPaid =
      markEarlierPaid && entry.month < markEarlierPaid.beforeMonth;

    if (isEarlierPaid) {
      docsToInsert.push({
        customerId: customer._id,
        loanNumber: customer.loanNumber,
        month: entry.month,
        dueDate: entry.dueDate,
        amount: customer.emiAmount,
        status: 'paid',
        paidVia: 'manual',
        paidAt: entry.dueDate,
        statusUpdatedBy: actor._id,
        statusUpdatedAt: now
      });
    } else {
      docsToInsert.push({
        customerId: customer._id,
        loanNumber: customer.loanNumber,
        month: entry.month,
        dueDate: entry.dueDate,
        amount: customer.emiAmount,
        status: 'pending'
      });
    }
  }

  let paidCreated = 0;
  let pendingCreated = 0;

  if (docsToInsert.length > 0) {
    const failedIndices = new Set();
    try {
      await MonthlyEmi.insertMany(docsToInsert, { ordered: false });
    } catch (err) {
      const rawWriteErrors = err?.writeErrors;
      const writeErrors = Array.isArray(rawWriteErrors)
        ? rawWriteErrors
        : rawWriteErrors
          ? [rawWriteErrors]
          : [];
      const nonDuplicate = writeErrors.find(
        (e) => (e?.code ?? e?.err?.code) !== 11000
      );
      if (nonDuplicate || (writeErrors.length === 0 && err?.code !== 11000)) {
        throw err;
      }
      for (const writeErr of writeErrors) {
        if (Number.isInteger(writeErr?.index)) {
          failedIndices.add(writeErr.index);
        }
      }
    }

    for (let i = 0; i < docsToInsert.length; i += 1) {
      if (failedIndices.has(i)) {
        continue;
      }
      if (docsToInsert[i].status === 'paid') {
        paidCreated += 1;
      } else {
        pendingCreated += 1;
      }
    }
  }

  const created = paidCreated + pendingCreated;
  const existing = targetEntries.length - created;

  if (created > 0) {
    await logActivity({
      actor,
      action: 'emi.backfill',
      entity: 'emi',
      entityId: customer._id,
      after: {
        customerId: String(customer._id),
        loanNumber: customer.loanNumber,
        fromMonth: targetEntries[0].month,
        throughMonth: effectiveThrough,
        created,
        paidCreated,
        pendingCreated,
        markEarlierPaidBefore: markEarlierPaid?.beforeMonth || null
      },
      reason: markEarlierPaid?.reason?.trim() || undefined,
      req
    });
  }

  return {
    created,
    existing,
    paidCreated,
    pendingCreated
  };
}

export async function updateCustomerMonthEmiStatus({
  customerId,
  month,
  status,
  reason,
  actor,
  req
}) {
  const customer = await Customer.findById(customerId).lean();
  if (!customer) {
    throw new AppError(404, 'NOT_FOUND', 'Customer not found');
  }

  if (month > currentIstMonth()) {
    throw new AppError(
      400,
      'VALIDATION_ERROR',
      'Cannot set status for a future month'
    );
  }

  const dueDate = getDueDateForMonth(customer, month);
  if (!dueDate) {
    throw new AppError(
      400,
      'VALIDATION_ERROR',
      'Month is not in this customer’s EMI schedule'
    );
  }

  const existing = await MonthlyEmi.findOne({
    customerId: customer._id,
    month
  }).lean();

  if (existing) {
    return updateEmiStatus({
      id: existing._id,
      status,
      reason,
      actor,
      req
    });
  }

  const session = await mongoose.startSession();
  let result = null;
  let duplicateDetected = false;

  try {
    await session.withTransaction(async () => {
      const [created] = await MonthlyEmi.create(
        [
          {
            customerId: customer._id,
            loanNumber: customer.loanNumber,
            month,
            dueDate,
            amount: customer.emiAmount,
            status: 'pending'
          }
        ],
        { session }
      );

      result = await updateEmiStatus({
        id: created._id,
        status,
        reason,
        actor,
        req,
        session,
        createdNew: true,
        skipLog: true
      });
    });
  } catch (err) {
    if (err?.code === 11000) {
      duplicateDetected = true;
    } else {
      throw err;
    }
  } finally {
    await session.endSession();
  }

  if (duplicateDetected) {
    const concurrentRow = await MonthlyEmi.findOne({
      customerId: customer._id,
      month
    }).lean();
    if (!concurrentRow) {
      throw new AppError(
        409,
        'CONFLICT',
        'This EMI was changed by someone else. Refresh and try again.'
      );
    }
    return updateEmiStatus({
      id: concurrentRow._id,
      status,
      reason,
      actor,
      req
    });
  }

  await logActivity({
    actor,
    action: 'emi.status_change',
    entity: 'emi',
    entityId: result.id,
    before: { status: 'none' },
    after: { status },
    reason: reason ? reason.trim() : undefined,
    req
  });

  return result;
}

export async function bulkUpdateCustomerMonthsStatus({
  customerId,
  months,
  status,
  reason,
  actor,
  req
}) {
  const customer = await Customer.findById(customerId).lean();
  if (!customer) {
    throw new AppError(404, 'NOT_FOUND', 'Customer not found');
  }

  const trimmedReason = reason ? reason.trim() : '';

  const uniqueMonths = Array.from(new Set(months));
  const nowIstMonth = currentIstMonth();
  const monthDueDates = new Map();

  for (const month of uniqueMonths) {
    if (month > nowIstMonth) {
      throw new AppError(
        400,
        'VALIDATION_ERROR',
        `Cannot set status for a future month (${month})`
      );
    }
    const dueDate = getDueDateForMonth(customer, month);
    if (!dueDate) {
      throw new AppError(
        400,
        'VALIDATION_ERROR',
        `Month ${month} is not in this customer’s EMI schedule`
      );
    }
    monthDueDates.set(month, dueDate);
  }

  const session = await mongoose.startSession();
  let updated = 0;
  let created = 0;
  const skipped = [];
  let logEntries = [];

  try {
    await session.withTransaction(async () => {
      updated = 0;
      created = 0;
      skipped.length = 0;
      logEntries = [];

      const existingRows = await MonthlyEmi.find({
        customerId: customer._id,
        month: { $in: uniqueMonths }
      })
        .session(session)
        .lean();

      const byMonth = new Map(existingRows.map((row) => [row.month, row]));
      const toInsert = [];
      const toUpdate = [];
      const now = new Date();

      for (const month of uniqueMonths) {
        const existing = byMonth.get(month);
        if (!existing) {
          const newId = new mongoose.Types.ObjectId();
          const doc = {
            _id: newId,
            customerId: customer._id,
            loanNumber: customer.loanNumber,
            month,
            dueDate: monthDueDates.get(month),
            amount: customer.emiAmount,
            status,
            statusUpdatedBy: actor._id,
            statusUpdatedAt: now
          };
          if (status === 'paid') {
            doc.paidVia = 'manual';
            doc.paidAt = now;
          }
          toInsert.push(doc);
          logEntries.push({
            actor,
            action: 'emi.status_change',
            entity: 'emi',
            entityId: newId,
            before: { status: 'none' },
            after: { status },
            reason: trimmedReason || undefined,
            req
          });
          continue;
        }

        if (existing.status === status) {
          skipped.push({ month, reason: `Already ${status}` });
          continue;
        }

        if (existing.status === 'paid') {
          if (existing.paidVia === 'razorpay' && actor.role !== 'superadmin') {
            skipped.push({ month, reason: 'Paid via Razorpay' });
            continue;
          }
        }

        toUpdate.push(existing);
        logEntries.push({
          actor,
          action: 'emi.status_change',
          entity: 'emi',
          entityId: existing._id,
          before: { status: existing.status },
          after: { status },
          reason: trimmedReason || undefined,
          req
        });
      }

      if (toInsert.length > 0) {
        await MonthlyEmi.insertMany(toInsert, { session });
        created = toInsert.length;
      }

      if (toUpdate.length > 0) {
        const setFields = {
          status,
          statusUpdatedBy: actor._id,
          statusUpdatedAt: now
        };
        const updateDoc =
          status === 'paid'
            ? { $set: { ...setFields, paidVia: 'manual', paidAt: now } }
            : {
                $set: setFields,
                $unset: { paidAt: 1, paidVia: 1, paymentId: 1 }
              };

        await MonthlyEmi.bulkWrite(
          toUpdate.map((row) => ({
            updateOne: {
              filter: { _id: row._id, status: row.status },
              update: updateDoc
            }
          })),
          { session }
        );
        updated = toUpdate.length;
      }
    });
  } finally {
    await session.endSession();
  }

  await logMany(logEntries);

  return {
    updated,
    created,
    skipped
  };
}
