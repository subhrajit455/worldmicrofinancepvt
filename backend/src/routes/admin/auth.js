import { Router } from 'express';
import * as authController from '../../controllers/admin/authController.js';
import { authAdmin } from '../../middleware/authAdmin.js';
import { loginRateLimiter } from '../../middleware/rateLimit.js';
import { validate } from '../../middleware/validate.js';
import { requireJsonContentType } from '../../middleware/requireJson.js';
import { asyncHandler } from '../../utils/asyncHandler.js';
import {
  changePasswordValidator,
  disableTwoFactorValidator,
  enableTwoFactorValidator,
  loginValidator,
  verifyTwoFactorValidator
} from '../../validators/authValidator.js';

const router = Router();

router.post(
  '/login',
  requireJsonContentType,
  loginRateLimiter,
  validate(loginValidator),
  asyncHandler(authController.login)
);

router.post(
  '/2fa/verify',
  requireJsonContentType,
  validate(verifyTwoFactorValidator),
  asyncHandler(authController.verifyTwoFactor)
);

router.post(
  '/logout',
  requireJsonContentType,
  asyncHandler(authAdmin),
  validate(),
  asyncHandler(authController.logout)
);

router.get(
  '/me',
  asyncHandler(authAdmin),
  validate(),
  asyncHandler(authController.getMe)
);

router.post(
  '/change-password',
  requireJsonContentType,
  asyncHandler(authAdmin),
  validate(changePasswordValidator),
  asyncHandler(authController.changePassword)
);

router.post(
  '/2fa/setup',
  requireJsonContentType,
  asyncHandler(authAdmin),
  validate(),
  asyncHandler(authController.setupTwoFactor)
);

router.post(
  '/2fa/enable',
  requireJsonContentType,
  asyncHandler(authAdmin),
  validate(enableTwoFactorValidator),
  asyncHandler(authController.enableTwoFactor)
);

router.post(
  '/2fa/disable',
  requireJsonContentType,
  asyncHandler(authAdmin),
  validate(disableTwoFactorValidator),
  asyncHandler(authController.disableTwoFactor)
);

export default router;
