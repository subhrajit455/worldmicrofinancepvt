import { Router } from 'express';
import * as staffController from '../../controllers/admin/staffController.js';
import { authAdmin } from '../../middleware/authAdmin.js';
import { requireRole } from '../../middleware/requireRole.js';
import { requireJsonContentType } from '../../middleware/requireJson.js';
import { validate } from '../../middleware/validate.js';
import { asyncHandler } from '../../utils/asyncHandler.js';
import {
  createStaffValidator,
  listStaffValidator,
  resetStaffPasswordValidator,
  updateStaffValidator
} from '../../validators/staffValidator.js';

const router = Router();

router.use(asyncHandler(authAdmin), requireRole('superadmin'));

router.get(
  '/',
  validate(listStaffValidator),
  asyncHandler(staffController.listStaff)
);

router.post(
  '/',
  requireJsonContentType,
  validate(createStaffValidator),
  asyncHandler(staffController.createStaff)
);

router.put(
  '/:id',
  requireJsonContentType,
  validate(updateStaffValidator),
  asyncHandler(staffController.updateStaff)
);

router.post(
  '/:id/reset-password',
  requireJsonContentType,
  validate(resetStaffPasswordValidator),
  asyncHandler(staffController.resetStaffPassword)
);

export default router;
