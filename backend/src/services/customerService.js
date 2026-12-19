import { Customer } from '../models/Customer.js';
import { MonthlyEmi } from '../models/MonthlyEmi.js';
import { AppError } from '../utils/appError.js';
import { formatUtcDate, todayIst, todayIstString } from '../utils/dates.js';
import { logActivity } from './activityLogger.js';
import { computeBreakdown, computeLateDays } from './chargeCalculator.js';
import { getSettings } from './chargeSettingsService.js';
import { formatEmiItem } from './emiService.js';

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

export async function listCustomers({ q, isActive, page, limit }) {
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

  const skip = (page - 1) * limit;
  const [items, total] = await Promise.all([
    Customer.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit),
    Customer.countDocuments(filter)
  ]);

  return {
    items: items.map((item) => item.toJSON()),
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

  const today = todayIst();
  const customerPlain = customer.toJSON();
  const customerInfo = {
    _id: customer._id,
    name: customer.name,
    phone: customer.phone,
    isActive: customer.isActive,
    loanStartDate: customer.loanStartDate,
    durationMonths: customer.durationMonths,
    emiDueDay: customer.emiDueDay,
    emiAmount: customer.emiAmount
  };

  return {
    ...customerPlain,
    emis: emis.map((emi) => formatEmiItem(emi, customerInfo, { today, settings }))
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

  const prevActive = target.isActive;
  const activeChanged =
    data.isActive !== undefined && data.isActive !== prevActive;

  if (activeChanged) {
    target.isActive = data.isActive;
  }

  await target.save();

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
