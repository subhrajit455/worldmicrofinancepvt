import mongoose from 'mongoose';
import { Payment } from '../models/Payment.js';
import { razorpay } from '../config/razorpay.js';
import { getSummary } from './paySummaryService.js';
import { AppError } from '../utils/appError.js';
import { env } from '../config/env.js';

const MIN_ORDER_PAISA = 100;

export async function createOrder(customer, { expectedTotal } = {}) {
  const summary = await getSummary(customer);
  const { totals, items, currency } = summary;
  const total = totals.total;

  if (!total || total < MIN_ORDER_PAISA) {
    throw new AppError(400, 'NOT_ELIGIBLE', 'No payable amount for this loan.');
  }

  if (expectedTotal !== undefined && expectedTotal !== total) {
    throw new AppError(409, 'AMOUNT_CHANGED', 'The amount has changed since you opened the summary.', {
      summary
    });
  }

  const emiIds = items.map((item) => new mongoose.Types.ObjectId(item.emiId));

  const existing = await Payment.findOne({
    customerId: customer._id,
    status: 'created',
    emiIds: { $all: emiIds, $size: emiIds.length },
    'breakdown.total': total
  }).lean();

  if (existing) {
    return {
      orderId: existing.orderId,
      razorpayKeyId: env.RAZORPAY_KEY_ID,
      amount: existing.breakdown.total,
      currency: existing.currency
    };
  }

  await Payment.updateMany(
    { customerId: customer._id, status: 'created' },
    { status: 'expired' }
  );

  const paymentId = new mongoose.Types.ObjectId();
  const receipt = paymentId.toHexString();

  let razorpayOrder;
  try {
    razorpayOrder = await razorpay.orders.create({
      amount: total,
      currency,
      receipt,
      notes: { loanNumber: customer.loanNumber }
    });
  } catch (err) {
    const code = err?.statusCode || err?.code || 'unknown';
    console.error(`Razorpay order creation failed: code=${code}`);
    throw new AppError(502, 'ORDER_FAILED', 'Unable to create the payment order. Please try again.');
  }

  const paymentDoc = {
    _id: paymentId,
    customerId: customer._id,
    loanNumber: customer.loanNumber,
    orderId: razorpayOrder.id,
    paymentId: undefined,
    emiIds,
    breakdown: {
      emi: totals.emi,
      lateDays: Math.max(0, ...items.map((item) => item.lateDays || 0)),
      charges: totals.charges,
      gst: totals.gst,
      total,
      items: items.map((item) => ({
        emiId: item.emiId,
        month: item.month,
        dueDate: item.dueDate,
        emi: item.emi,
        lateDays: item.lateDays,
        charges: item.charges,
        gst: item.gst,
        total: item.total
      }))
    },
    currency,
    status: 'created',
    method: undefined,
    lastFailureReason: undefined,
    lastFailureCode: undefined,
    reviewFlag: undefined,
    receiptNo: undefined,
    paidAt: undefined,
    webhookEventIds: [],
    rawEvent: undefined
  };

  try {
    await Payment.create(paymentDoc);
  } catch (err) {
    if (err.code === 11000) {
      const parallel = await Payment.findOne({
        customerId: customer._id,
        status: 'created'
      }).lean();
      if (parallel) {
        return {
          orderId: parallel.orderId,
          razorpayKeyId: env.RAZORPAY_KEY_ID,
          amount: parallel.breakdown.total,
          currency: parallel.currency
        };
      }
    }
    throw err;
  }

  return {
    orderId: razorpayOrder.id,
    razorpayKeyId: env.RAZORPAY_KEY_ID,
    amount: total,
    currency
  };
}
