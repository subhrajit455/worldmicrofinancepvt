import { Router } from 'express';
import * as payController from '../controllers/pay/index.js';
import { customerSession } from '../middleware/customerSession.js';
import { noStore } from '../middleware/noStore.js';
import { requireJsonContentType } from '../middleware/requireJson.js';
import { validate } from '../middleware/validate.js';
import {
  ipLookupRateLimiter,
  ipVerifyRateLimiter,
  loanLookupRateLimiter,
  loanResendRateLimiter,
  customerCreateOrderRateLimiter
} from '../middleware/payRateLimit.js';
import { customerReceiptRateLimiter } from '../middleware/reportRateLimit.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import {
  lookupValidator,
  resendOtpValidator,
  verifyOtpValidator,
  createOrderValidator,
  statusValidator
} from '../validators/payValidator.js';
import { receiptPaymentIdValidator } from '../validators/paymentValidator.js';

const router = Router();

router.use(noStore);

router.post(
  '/lookup',
  requireJsonContentType,
  ipLookupRateLimiter,
  loanLookupRateLimiter,
  validate(lookupValidator),
  asyncHandler(payController.lookup)
);

router.post(
  '/verify-otp',
  requireJsonContentType,
  ipVerifyRateLimiter,
  validate(verifyOtpValidator),
  asyncHandler(payController.verifyOtp)
);

router.post(
  '/resend-otp',
  requireJsonContentType,
  loanResendRateLimiter,
  validate(resendOtpValidator),
  asyncHandler(payController.resendOtp)
);

router.get('/summary', customerSession, validate(), asyncHandler(payController.summary));

router.post('/logout', requireJsonContentType, validate(), asyncHandler(payController.logout));

router.post(
  '/create-order',
  customerSession,
  customerCreateOrderRateLimiter,
  requireJsonContentType,
  validate(createOrderValidator),
  asyncHandler(payController.createOrder)
);

router.get(
  '/status/:orderId',
  customerSession,
  validate(statusValidator),
  asyncHandler(payController.status)
);

router.get(
  '/receipt/:paymentId',
  customerSession,
  customerReceiptRateLimiter,
  validate(receiptPaymentIdValidator),
  asyncHandler(payController.receipt)
);

export default router;
