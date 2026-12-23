import crypto from 'node:crypto';
import { Customer } from '../models/Customer.js';
import { MonthlyEmi } from '../models/MonthlyEmi.js';
import { OtpSession } from '../models/OtpSession.js';
import { Payment } from '../models/Payment.js';
import { AppError } from '../utils/appError.js';
import { sendMessage } from './messaging/index.js';
import { env } from '../config/env.js';

const INVALID_OTP_MESSAGE = 'The code is incorrect or has expired.';
const OTP_LENGTH = 6;

function generateOtp() {
  const otp = crypto.randomInt(0, 10 ** OTP_LENGTH).toString();
  return otp.padStart(OTP_LENGTH, '0');
}

function computeOtpHash(otp) {
  return crypto.createHmac('sha256', env.OTP_HMAC_SECRET).update(otp).digest('hex');
}

function compareOtp(otp, hash) {
  const computed = computeOtpHash(otp);
  if (computed.length !== hash.length) {
    return false;
  }
  return crypto.timingSafeEqual(Buffer.from(computed), Buffer.from(hash));
}

async function findEligibleCustomer(loanNumber) {
  const customer = await Customer.findOne({ loanNumber, isActive: true }).lean();
  if (!customer) {
    throw new AppError(404, 'LOAN_NOT_FOUND', 'Invalid or incorrect loan number.');
  }
  const [failedEmi, paidPayment] = await Promise.all([
    MonthlyEmi.findOne({
      customerId: customer._id,
      status: 'failed'
    })
      .select('_id')
      .lean(),
    Payment.findOne({
      customerId: customer._id,
      status: 'paid',
      receiptNo: { $exists: true, $ne: null }
    })
      .select('_id')
      .lean()
  ]);
  if (!failedEmi && !paidPayment) {
    throw new AppError(
      400,
      'NO_OVERDUE_EMI',
      'No overdue EMI found for this loan number.'
    );
  }
  return customer;
}

function withinCooldown(lastSentAt) {
  if (!lastSentAt) {
    return false;
  }
  const elapsedMs = Date.now() - new Date(lastSentAt).getTime();
  return elapsedMs < env.OTP_RESEND_COOLDOWN_SECONDS * 1000;
}

function atHourlyCap(resendCount) {
  return resendCount >= env.OTP_RESEND_MAX_PER_HOUR;
}

export async function generate() {
  return generateOtp();
}

export async function requestOtp(loanNumber) {
  const customer = await findEligibleCustomer(loanNumber);
  if (!customer) {
    return { ok: true };
  }

  const now = new Date();
  const existing = await OtpSession.findOne({
    loanNumber,
    verifiedAt: null,
    expiresAt: { $gt: now }
  })
    .sort({ createdAt: -1 })
    .lean();

  const shouldSend =
    !existing ||
    (!withinCooldown(existing.lastSentAt) && !atHourlyCap(existing.resendCount));

  if (!shouldSend) {
    return { ok: true };
  }

  const otp = generateOtp();
  const otpHash = computeOtpHash(otp);
  const expiresAt = new Date(Date.now() + env.OTP_EXPIRY_MINUTES * 60 * 1000);

  if (existing) {
    await OtpSession.findByIdAndUpdate(existing._id, {
      otpHash,
      attempts: 0,
      expiresAt,
      lastSentAt: now,
      $inc: { resendCount: 1 }
    });
  } else {
    await OtpSession.create({
      loanNumber,
      customerId: customer._id,
      otpHash,
      expiresAt,
      attempts: 0,
      resendCount: 1,
      lastSentAt: now
    });
  }

  sendMessage({
    channel: 'whatsapp',
    to: customer.phone,
    templateKey: 'otp',
    variables: { otp, minutes: env.OTP_EXPIRY_MINUTES }
  }).catch((err) => {
    console.error(`OTP send failed: loanNumber=${loanNumber} error=${err.message}`);
  });

  return { ok: true };
}

export async function verifyOtp(loanNumber, otp) {
  const now = new Date();
  const session = await OtpSession.findOne({
    loanNumber,
    verifiedAt: null,
    expiresAt: { $gt: now }
  })
    .sort({ createdAt: -1 })
    .lean();

  if (!session) {
    throw new AppError(400, 'INVALID_OTP', INVALID_OTP_MESSAGE);
  }

  if (session.attempts >= env.OTP_MAX_ATTEMPTS) {
    await OtpSession.findByIdAndUpdate(session._id, { expiresAt: now });
    throw new AppError(400, 'INVALID_OTP', INVALID_OTP_MESSAGE);
  }

  const valid = compareOtp(otp, session.otpHash);
  if (!valid) {
    const nextAttempts = session.attempts + 1;
    const update = { attempts: nextAttempts };
    if (nextAttempts >= env.OTP_MAX_ATTEMPTS) {
      update.expiresAt = now;
    }
    await OtpSession.findByIdAndUpdate(session._id, update);
    throw new AppError(400, 'INVALID_OTP', INVALID_OTP_MESSAGE);
  }

  const customer = await findEligibleCustomer(loanNumber);
  if (!customer) {
    throw new AppError(400, 'INVALID_OTP', INVALID_OTP_MESSAGE);
  }

  await OtpSession.findByIdAndUpdate(session._id, { verifiedAt: now });

  return { customerId: customer._id, loanNumber };
}
