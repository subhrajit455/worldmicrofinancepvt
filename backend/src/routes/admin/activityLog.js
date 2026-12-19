import { Router } from 'express';
import * as activityLogController from '../../controllers/admin/activityLogController.js';
import { authAdmin } from '../../middleware/authAdmin.js';
import { requireRole } from '../../middleware/requireRole.js';
import { validate } from '../../middleware/validate.js';
import { asyncHandler } from '../../utils/asyncHandler.js';
import { listActivityLogValidator } from '../../validators/activityLogValidator.js';

const router = Router();

router.use(asyncHandler(authAdmin), requireRole('superadmin'));

router.get(
  '/',
  validate(listActivityLogValidator),
  asyncHandler(activityLogController.listActivityLogs)
);

export default router;
