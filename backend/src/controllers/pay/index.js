import { env } from '../../config/env.js';
import { Payment } from '../../models/Payment.js';
import * as otpService from '../../services/otpService.js';
import { getSummary } from '../../services/paySummaryService.js';
import { signPaySession } from '../../services/payJwt.js';
import { createOrder as createRazorpayOrder } from '../../services/razorpayOrderService.js';
import * as receiptService from '../../services/receiptService.js';
import { AppError } from '../../utils/appError.js';

const LOOKUP_MESSAGE =
  'If this loan is eligible, an OTP has been sent to the registered mobile number.';

function getSessionCookieOptions() {
  return {
    httpOnly: true,
    secure: env.NODE_ENV === 'production',
    sameSite: 'strict',
    path: '/api/pay',
    maxAge: env.PAY_SESSION_MINUTES * 60 * 1000
  };
}

export async function lookup(req, res) {
  await otpService.requestOtp(req.body.loanNumber);
  res.status(200).json({
    success: true,
    data: { message: LOOKUP_MESSAGE }
  });
}

export async function verifyOtp(req, res) {
  const result = await otpService.verifyOtp(req.body.loanNumber, req.body.otp);

  const token = signPaySession({
    sub: String(result.customerId),
    loanNumber: result.loanNumber
  });
  res.cookie('pay_session', token, getSessionCookieOptions());

  res.status(200).json({
    success: true,
    data: {
      expiresAt: new Date(Date.now() + env.PAY_SESSION_MINUTES * 60 * 1000).toISOString()
    }
  });
}

export async function resendOtp(req, res) {
  await otpService.requestOtp(req.body.loanNumber);
  res.status(200).json({
    success: true,
    data: { message: LOOKUP_MESSAGE }
  });
}

export async function summary(req, res) {
  const data = await getSummary(req.payCustomer);
  res.status(200).json({ success: true, data });
}

export async function logout(req, res) {
  res.clearCookie('pay_session', {
    httpOnly: true,
    secure: env.NODE_ENV === 'production',
    sameSite: 'strict',
    path: '/api/pay'
  });
  res.status(200).json({
    success: true,
    data: { loggedOut: true }
  });
}

export async function createOrder(req, res, next) {
  try {
    const result = await createRazorpayOrder(req.payCustomer, {
      expectedTotal: req.body.expectedTotal
    });
    res.status(200).json({
      success: true,
      data: {
        orderId: result.orderId,
        razorpayKeyId: result.razorpayKeyId,
        amount: result.amount,
        currency: result.currency
      }
    });
  } catch (err) {
    if (err.code === 'AMOUNT_CHANGED') {
      return res.status(409).json({
        success: false,
        error: { code: 'AMOUNT_CHANGED', message: err.message },
        data: err.details && err.details.summary ? err.details.summary : undefined
      });
    }
    next(err);
  }
}

export async function status(req, res) {
  const payment = await Payment.findOne({
    orderId: req.params.orderId,
    customerId: req.payCustomer._id
  }).lean();

  if (!payment) {
    throw new AppError(404, 'NOT_FOUND', 'Order not found.');
  }

  res.status(200).json({
    success: true,
    data: {
      orderId: payment.orderId,
      status: payment.status,
      amount: payment.breakdown.total,
      paymentId: payment.paymentId,
      receiptNo: payment.receiptNo,
      paidAt: payment.paidAt,
      lastFailureReason: payment.lastFailureReason
    }
  });
}

export async function receipt(req, res) {
  const payment = await Payment.findOne({
    paymentId: req.params.paymentId,
    customerId: req.payCustomer._id,
    status: 'paid'
  }).lean();

  if (!payment) {
    throw new AppError(404, 'NOT_FOUND', 'Receipt not found.');
  }

  const pdfBuffer = await receiptService.buildReceiptPdf(payment);

  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader(
    'Content-Disposition',
    `attachment; filename="receipt-${payment.receiptNo}.pdf"`
  );
  res.setHeader('Content-Length', pdfBuffer.length);
  res.status(200).send(pdfBuffer);
}
