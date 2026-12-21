import * as paymentQueryService from '../../services/paymentQueryService.js';
import * as receiptService from '../../services/receiptService.js';
import * as mailService from '../../services/mailService.js';
import { Payment } from '../../models/Payment.js';
import { logActivity } from '../../services/activityLogger.js';
import { AppError } from '../../utils/appError.js';

export async function listPayments(req, res) {
  const data = await paymentQueryService.listPayments(req.query);
  res.status(200).json({ success: true, data });
}

export async function getPayment(req, res) {
  const data = await paymentQueryService.getPaymentById(req.params.id);
  if (!data) {
    throw new AppError(404, 'NOT_FOUND', 'Payment not found');
  }
  res.status(200).json({ success: true, data });
}

export async function downloadReceipt(req, res) {
  const payment = await paymentQueryService.getPaymentById(req.params.id);
  if (!payment || payment.status !== 'paid') {
    throw new AppError(404, 'NOT_FOUND', 'Receipt not found');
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

export async function resendReceipt(req, res) {
  const payment = await Payment.findById(req.params.id);
  if (!payment) {
    throw new AppError(404, 'NOT_FOUND', 'Payment not found');
  }
  if (payment.status !== 'paid') {
    throw new AppError(400, 'VALIDATION_ERROR', 'Receipt can only be resent for a paid payment');
  }

  const result = await mailService.sendReceiptEmail(payment);

  await logActivity({
    req,
    actor: req.admin,
    action: 'payment.email_resend',
    entity: 'payment',
    entityId: payment._id,
    after: {
      status: result.status,
      ...(result.errorCode ? { errorCode: result.errorCode } : {})
    }
  });

  res.status(200).json({
    success: true,
    data: { receiptEmail: result }
  });
}

export async function resolveReview(req, res) {
  if (req.admin.role !== 'superadmin') {
    throw new AppError(403, 'FORBIDDEN', 'Only a Super admin can mark a review as done');
  }

  const note = req.body.note.trim();
  const updated = await Payment.findOneAndUpdate(
    {
      _id: req.params.id,
      reviewFlag: { $exists: true, $ne: null, $ne: '' },
      'reviewResolved.at': { $exists: false }
    },
    {
      $set: {
        reviewResolved: {
          by: req.admin._id,
          at: new Date(),
          note
        }
      }
    },
    { new: true }
  ).lean();

  if (!updated) {
    const exists = await Payment.exists({ _id: req.params.id });
    if (!exists) {
      throw new AppError(404, 'NOT_FOUND', 'Payment not found');
    }
    throw new AppError(409, 'CONFLICT', 'This review is already resolved or not needed.');
  }

  await logActivity({
    req,
    actor: req.admin,
    action: 'payment.review_resolve',
    entity: 'payment',
    entityId: updated._id,
    after: { reviewResolved: updated.reviewResolved }
  });

  res.status(200).json({
    success: true,
    data: { reviewResolved: updated.reviewResolved }
  });
}
