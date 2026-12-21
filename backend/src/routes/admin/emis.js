import { Router } from 'express';
import * as emiController from '../../controllers/admin/emiController.js';
import { authAdmin } from '../../middleware/authAdmin.js';
import { requireJsonContentType } from '../../middleware/requireJson.js';
import { validate } from '../../middleware/validate.js';
import { asyncHandler } from '../../utils/asyncHandler.js';
import {
  bulkUpdateEmiStatusValidator,
  generateEmisValidator,
  listAwaitingUpdateValidator,
  listEmisValidator,
  updateEmiStatusValidator
} from '../../validators/emiValidator.js';

const router = Router();

router.use(asyncHandler(authAdmin));

router.get(
  '/',
  validate(listEmisValidator),
  asyncHandler(emiController.listEmis)
);

router.get(
  '/awaiting-update',
  validate(listAwaitingUpdateValidator),
  asyncHandler(emiController.listAwaitingUpdate)
);

router.post(
  '/generate',
  requireJsonContentType,
  validate(generateEmisValidator),
  asyncHandler(emiController.generateEmis)
);

router.put(
  '/bulk-status',
  requireJsonContentType,
  validate(bulkUpdateEmiStatusValidator),
  asyncHandler(emiController.bulkUpdateEmiStatus)
);

router.put(
  '/:id/status',
  requireJsonContentType,
  validate(updateEmiStatusValidator),
  asyncHandler(emiController.updateEmiStatus)
);

export default router;
