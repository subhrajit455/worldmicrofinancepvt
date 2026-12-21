import { Router } from 'express';
import { getDbState } from '../config/db.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { validate } from '../middleware/validate.js';
import adminAuthRoutes from './admin/auth.js';
import adminChargeRoutes from './admin/charges.js';
import adminCustomerRoutes from './admin/customers.js';
import adminDashboardRoutes from './admin/dashboard.js';
import adminEmiRoutes from './admin/emis.js';
import adminPaymentRoutes from './admin/payments.js';
import adminReportRoutes from './admin/reports.js';
import adminStaffRoutes from './admin/staff.js';
import adminActivityLogRoutes from './admin/activityLog.js';
import payRoutes from './pay.js';

const router = Router();

router.get(
  '/health',
  validate(),
  asyncHandler(async function healthCheck(_req, res) {
    const db = getDbState();
    if (db !== 'connected') {
      res.status(503).json({ status: 'error', db: 'disconnected' });
      return;
    }

    res.status(200).json({ status: 'ok', db: 'connected' });
  })
);

router.use('/admin/auth', adminAuthRoutes);
router.use('/admin/customers', adminCustomerRoutes);
router.use('/admin/emis', adminEmiRoutes);
router.use('/admin/charges', adminChargeRoutes);
router.use('/admin/staff', adminStaffRoutes);
router.use('/admin/activity-log', adminActivityLogRoutes);
router.use('/admin/payments', adminPaymentRoutes);
router.use('/admin/reports', adminReportRoutes);
router.use('/admin/dashboard', adminDashboardRoutes);
router.use('/pay', payRoutes);

export default router;
