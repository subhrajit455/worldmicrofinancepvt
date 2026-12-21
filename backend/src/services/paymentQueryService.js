import { Payment } from '../models/Payment.js';
import { Customer } from '../models/Customer.js';
import { MonthlyEmi } from '../models/MonthlyEmi.js';
import { AdminUser } from '../models/AdminUser.js';
import { istRangeFromDates } from '../utils/dates.js';

function escapeRegex(value) {
  return String(value || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function buildFilter({ status, from, to, q, flagged }) {
  const filter = {};
  if (status) {
    filter.status = status;
  }
  if (from || to) {
    const range = istRangeFromDates(from, to);
    if (range) {
      const paidAtFilter = {};
      if (range.start) paidAtFilter.$gte = range.start;
      if (range.nextStart) paidAtFilter.$lt = range.nextStart;
      if (Object.keys(paidAtFilter).length > 0) {
        filter.paidAt = paidAtFilter;
      }
    }
  }
  if (q && q.trim()) {
    const trimmed = q.trim();
    const escaped = escapeRegex(trimmed);
    const regex = new RegExp(`^${escaped}`, 'i');
    filter.$or = [
      { orderId: regex },
      { paymentId: regex },
      { receiptNo: regex },
      { loanNumber: regex }
    ];
  }
  if (flagged === true || flagged === 'true') {
    filter.reviewFlag = { $exists: true, $ne: null, $ne: '' };
  }
  return filter;
}

function mapItem(doc) {
  return {
    id: String(doc._id),
    orderId: doc.orderId,
    paymentId: doc.paymentId || null,
    receiptNo: doc.receiptNo || null,
    loanNumber: doc.loanNumber,
    customerName: doc.customerName || '',
    amount: doc.breakdown ? doc.breakdown.total : 0,
    status: doc.status,
    method: doc.method || null,
    paidAt: doc.paidAt || null,
    createdAt: doc.createdAt || null,
    reviewFlag: doc.reviewFlag || null,
    reviewResolved: doc.reviewResolved || null,
    receiptEmail: doc.receiptEmail
      ? { status: doc.receiptEmail.status }
      : null
  };
}

export async function listPayments({ status, from, to, q, flagged, page, limit }) {
  const filter = buildFilter({ status, from, to, q, flagged });
  const skip = (page - 1) * limit;

  const [items, total] = await Promise.all([
    Payment.find(filter)
      .sort({ paidAt: -1, createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    Payment.countDocuments(filter)
  ]);

  const customerIds = [...new Set(items.map((d) => String(d.customerId)))];
  const customers = await Customer.find(
    { _id: { $in: customerIds } },
    'name'
  ).lean();
  const customerNameById = new Map(customers.map((c) => [String(c._id), c.name || '']));

  return {
    items: items.map((doc) => ({
      ...mapItem(doc),
      customerName: customerNameById.get(String(doc.customerId)) || ''
    })),
    page,
    limit,
    total
  };
}

export async function getPaymentById(id) {
  const payment = await Payment.findById(id).lean();
  if (!payment) {
    return null;
  }

  const customer = await Customer.findById(payment.customerId).select('name phone').lean();

  const emis = await MonthlyEmi.find({
    _id: { $in: (payment.emiIds || []) }
  })
    .select('month status paidVia dueDate amount')
    .lean();

  const rawEvent = payment.rawEvent || {};

  let reviewResolved = null;
  if (payment.reviewResolved && payment.reviewResolved.at) {
    let byName = null;
    if (payment.reviewResolved.by) {
      const resolver = await AdminUser.findById(payment.reviewResolved.by)
        .select('name')
        .lean();
      byName = resolver ? resolver.name : null;
    }
    reviewResolved = {
      by: payment.reviewResolved.by ? String(payment.reviewResolved.by) : null,
      byName,
      at: payment.reviewResolved.at,
      note: payment.reviewResolved.note || ''
    };
  }

  return {
    id: String(payment._id),
    orderId: payment.orderId,
    paymentId: payment.paymentId || null,
    receiptNo: payment.receiptNo || null,
    loanNumber: payment.loanNumber,
    customerName: customer ? customer.name : '',
    customerPhone: customer ? customer.phone : '',
    amount: payment.breakdown ? payment.breakdown.total : 0,
    status: payment.status,
    method: payment.method || null,
    paidAt: payment.paidAt || null,
    createdAt: payment.createdAt || null,
    reviewFlag: payment.reviewFlag || null,
    reviewResolved,
    receiptEmail: payment.receiptEmail
      ? {
          status: payment.receiptEmail.status,
          at: payment.receiptEmail.at || null,
          errorCode: payment.receiptEmail.errorCode || null
        }
      : null,
    breakdown: payment.breakdown || {},
    emis: emis.map((e) => ({
      emiId: String(e._id),
      month: e.month,
      status: e.status,
      paidVia: e.paidVia || null,
      dueDate: e.dueDate || null,
      amount: e.amount
    })),
    rawEvent
  };
}
