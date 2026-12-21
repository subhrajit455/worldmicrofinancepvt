import { Router } from 'express';
import * as paymentController from '../../controllers/admin/paymentController.js';
import { authAdmin } from '../../middleware/authAdmin.js';
import { requireRole } from '../../middleware/requireRole.js';
import { requireJsonContentType } from '../../middleware/requireJson.js';
import { validate } from '../../middleware/validate.js';
import { resendReceiptRateLimiter } from '../../middleware/reportRateLimit.js';
import { asyncHandler } from '../../utils/asyncHandler.js';
import {
  listPaymentsValidator,
  getPaymentValidator,
  resendReceiptValidator,
  resolveReviewValidator
} from '../../validators/paymentValidator.js';

const router = Router();

router.use(asyncHandler(authAdmin));

router.get('/', validate(listPaymentsValidator), asyncHandler(paymentController.listPayments));

router.get(
  '/:id',
  validate(getPaymentValidator),
  asyncHandler(paymentController.getPayment)
);

router.get(
  '/:id/receipt',
  validate(getPaymentValidator),
  asyncHandler(paymentController.downloadReceipt)
);

router.post(
  '/:id/resend-receipt',
  validate(resendReceiptValidator),
  resendReceiptRateLimiter,
  asyncHandler(paymentController.resendReceipt)
);

router.put(
  '/:id/review',
  requireJsonContentType,
  validate(resolveReviewValidator),
  requireRole('superadmin'),
  asyncHandler(paymentController.resolveReview)
);

export default router;
