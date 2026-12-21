import { Router } from 'express';
import * as chargeController from '../../controllers/admin/chargeController.js';
import { authAdmin } from '../../middleware/authAdmin.js';
import { requireJsonContentType } from '../../middleware/requireJson.js';
import { requireRole } from '../../middleware/requireRole.js';
import { validate } from '../../middleware/validate.js';
import { asyncHandler } from '../../utils/asyncHandler.js';
import {
  adjustChargeValidator,
  previewChargeValidator,
  removeAdjustmentValidator,
  updateChargeSettingsValidator
} from '../../validators/chargeValidator.js';

const router = Router();

router.use(asyncHandler(authAdmin));

router.get('/settings', validate(), asyncHandler(chargeController.getSettings));

router.put(
  '/settings',
  requireRole('superadmin'),
  requireJsonContentType,
  validate(updateChargeSettingsValidator),
  asyncHandler(chargeController.updateSettings)
);

router.post(
  '/preview',
  requireRole('superadmin'),
  requireJsonContentType,
  validate(previewChargeValidator),
  asyncHandler(chargeController.previewCharge)
);

router.post(
  '/adjust',
  requireJsonContentType,
  validate(adjustChargeValidator),
  asyncHandler(chargeController.adjustCharge)
);

router.post(
  '/adjust/remove',
  requireJsonContentType,
  validate(removeAdjustmentValidator),
  asyncHandler(chargeController.removeAdjustment)
);

export default router;
