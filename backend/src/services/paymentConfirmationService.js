import mongoose from 'mongoose';
import { Payment } from '../models/Payment.js';
import { Counter } from '../models/Counter.js';
import { MonthlyEmi } from '../models/MonthlyEmi.js';
import { logActivity } from './activityLogger.js';
import { todayIstString } from '../utils/dates.js';
import { sendReceiptEmail } from './mailService.js';

const MAX_TX_ATTEMPTS = 5;

function sanitiseRawEvent(entity) {
  const raw = {};
  const fields = [
    'id',
    'order_id',
    'amount',
    'currency',
    'status',
    'method',
    'captured',
    'error_code',
    'error_description',
    'created_at'
  ];
  for (const field of fields) {
    if (entity[field] !== undefined && entity[field] !== null) {
      raw[field] = entity[field];
    }
  }
  return raw;
}

function receiptKey() {
  return `receipt-${todayIstString().slice(0, 4)}`;
}

function formatReceiptNo(seq) {
  const year = todayIstString().slice(0, 4);
  return `RCP-${year}-${String(seq).padStart(6, '0')}`;
}

async function nextReceiptNo(session) {
  const counter = await Counter.findOneAndUpdate(
    { key: receiptKey() },
    { $inc: { seq: 1 } },
    { session, upsert: true, new: true }
  );
  if (!counter) {
    await Counter.create([{ key: receiptKey(), seq: 1 }], { session });
    return formatReceiptNo(1);
  }
  return formatReceiptNo(counter.seq);
}

function isTransientTransactionError(err) {
  if (!err) {
    return false;
  }
  if (typeof err.hasErrorLabel === 'function') {
    if (
      err.hasErrorLabel('TransientTransactionError') ||
      err.hasErrorLabel('UnknownTransactionCommitResult')
    ) {
      return true;
    }
  }
  if (Array.isArray(err.errorLabels)) {
    if (
      err.errorLabels.includes('TransientTransactionError') ||
      err.errorLabels.includes('UnknownTransactionCommitResult')
    ) {
      return true;
    }
  }
  return err.code === 112;
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function runConfirmationAttempt({
  orderPaymentId,
  eventId,
  paymentId,
  amount,
  method,
  rawEvent
}) {
  const session = await mongoose.startSession();
  session.startTransaction();
  try {
    const current = await Payment.findById(orderPaymentId).session(session).lean();
    if (!current) {
      await session.abortTransaction();
      return { handled: 'ignored', reason: 'payment not found' };
    }
    if (
      current.status === 'paid' ||
      (Array.isArray(current.webhookEventIds) && current.webhookEventIds.includes(eventId)) ||
      (paymentId && current.paymentId === paymentId)
    ) {
      await session.abortTransaction();
      return { handled: 'duplicate' };
    }

    const generatedReceiptNo = await nextReceiptNo(session);
    const paidNow = new Date();

    const updated = await Payment.findOneAndUpdate(
      { _id: orderPaymentId, status: { $ne: 'paid' } },
      {
        $set: {
          status: 'paid',
          paymentId,
          method: method || null,
          paidAt: paidNow,
          receiptNo: generatedReceiptNo,
          rawEvent
        },
        $push: { webhookEventIds: eventId }
      },
      { session, new: true }
    );

    if (!updated) {
      await session.abortTransaction();
      return { handled: 'duplicate' };
    }

    let reviewFlag;
    const amountMatches = Number(amount) === updated.breakdown.total;

    if (amountMatches) {
      const emis = await MonthlyEmi.find({
        _id: { $in: updated.emiIds }
      }).session(session);

      let someAlreadyPaid = false;
      for (const emi of emis) {
        if (emi.status === 'paid') {
          someAlreadyPaid = true;
          continue;
        }
        emi.status = 'paid';
        emi.paidAt = paidNow;
        emi.paidVia = 'razorpay';
        emi.paymentId = updated._id;
        await emi.save({ session });
      }

      if (someAlreadyPaid) {
        reviewFlag = 'emi_already_paid';
      }
    } else {
      reviewFlag = 'amount_mismatch';
    }

    if (reviewFlag) {
      updated.reviewFlag = reviewFlag;
      await Payment.findByIdAndUpdate(updated._id, { reviewFlag }, { session });
    }

    await session.commitTransaction();
    return { handled: 'confirmed', payment: updated, reviewFlag };
  } catch (err) {
    if (session.inTransaction()) {
      await session.abortTransaction().catch(() => {});
    }
    throw err;
  } finally {
    await session.endSession();
  }
}

export async function processWebhookEvent(event, eventId) {
  const paymentEntity =
    (event && event.payload && event.payload.payment && event.payload.payment.entity) || {};
  const orderEntity =
    (event && event.payload && event.payload.order && event.payload.order.entity) || {};

  const orderId = paymentEntity.order_id || orderEntity.id;
  const paymentId = paymentEntity.id || null;
  const amount = paymentEntity.amount ?? orderEntity.amount;

  const sourceEntity = Object.keys(paymentEntity).length ? paymentEntity : orderEntity;
  const rawEvent = sanitiseRawEvent(sourceEntity);

  if (!orderId) {
    return { handled: 'ignored', reason: 'no order id' };
  }

  const payment = await Payment.findOne({ orderId }).lean();
  if (!payment) {
    return { handled: 'ignored', reason: 'payment not found' };
  }

  if (payment.webhookEventIds.includes(eventId)) {
    return { handled: 'duplicate' };
  }
  if (paymentId && payment.paymentId === paymentId) {
    return { handled: 'duplicate' };
  }

  const eventType = event && event.event ? String(event.event) : '';

  if (eventType === 'payment.failed') {
    if (payment.status !== 'created') {
      return { handled: 'ignored', reason: 'payment not open' };
    }
    await Payment.findByIdAndUpdate(payment._id, {
      lastFailureReason: paymentEntity.error_description || null,
      lastFailureCode: paymentEntity.error_code || null
    });
    return { handled: 'failed' };
  }

  if (eventType !== 'payment.captured' && eventType !== 'order.paid') {
    return { handled: 'ignored', reason: 'unknown event type' };
  }

  let commitResult = null;
  for (let attempt = 1; attempt <= MAX_TX_ATTEMPTS; attempt += 1) {
    try {
      commitResult = await runConfirmationAttempt({
        orderPaymentId: payment._id,
        eventId,
        paymentId,
        amount,
        method: paymentEntity.method || null,
        rawEvent
      });
      break;
    } catch (err) {
      if (!isTransientTransactionError(err) || attempt === MAX_TX_ATTEMPTS) {
        throw err;
      }
      const jitterMs = 10 + Math.floor(Math.random() * 40);
      await sleep(jitterMs);
    }
  }

  if (!commitResult || commitResult.handled !== 'confirmed') {
    return commitResult || { handled: 'duplicate' };
  }

  const { payment: updated, reviewFlag } = commitResult;

  await logActivity({
    actor: null,
    action: 'payment.confirmed',
    entity: 'payment',
    entityId: updated._id
  });
  if (reviewFlag) {
    await logActivity({
      actor: null,
      action: 'payment.review_required',
      entity: 'payment',
      entityId: updated._id
    });
  }

  // Receipt email is sent fire-and-forget after commit and activity logs so
  // webhook response time and correctness never depend on SMTP delivery.
  sendReceiptEmail(updated).catch((err) => {
    console.error(`Receipt email failed for payment ${updated._id}: ${err.message}`);
  });

  return { handled: 'confirmed', payment: updated, reviewFlag };
}
