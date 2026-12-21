import { Router } from 'express';
import { MonthlyEmi } from '../../models/MonthlyEmi.js';
import { Payment } from '../../models/Payment.js';
import { Customer } from '../../models/Customer.js';
import { authAdmin } from '../../middleware/authAdmin.js';
import { validate } from '../../middleware/validate.js';
import { asyncHandler } from '../../utils/asyncHandler.js';
import { dashboardSummaryValidator } from '../../validators/paymentValidator.js';
import { getSettings } from '../../services/chargeSettingsService.js';
import { computeLateDays, computeBreakdown } from '../../services/chargeCalculator.js';
import {
  todayIst,
  currentIstMonth,
  istMonthRange,
  formatUtcDate
} from '../../utils/dates.js';
import { AppError } from '../../utils/appError.js';

const router = Router();

router.use(asyncHandler(authAdmin));

router.get(
  '/summary',
  validate(dashboardSummaryValidator),
  asyncHandler(async (req, res) => {
    const month = req.query.month || currentIstMonth();
    const range = istMonthRange(month);

    if (!range) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Invalid month');
    }

    const today = todayIst();

    const [
      failedCount,
      pendingCount,
      paymentTotals,
      reviewCount,
      activeCustomerIds,
      recentFailed,
      settings
    ] = await Promise.all([
      MonthlyEmi.countDocuments({ month, status: 'failed' }),
      MonthlyEmi.countDocuments({ month, status: 'pending' }),
      Payment.aggregate([
        {
          $match: {
            status: 'paid',
            paidAt: { $gte: range.start, $lt: range.nextStart }
          }
        },
        {
          $group: {
            _id: null,
            recoveredAmount: { $sum: { $ifNull: ['$breakdown.emi', 0] } },
            chargesCollected: { $sum: { $ifNull: ['$breakdown.charges', 0] } }
          }
        }
      ]),
      Payment.countDocuments({
        reviewFlag: { $exists: true, $ne: null, $ne: '' },
        'reviewResolved.at': { $exists: false }
      }),
      Customer.find({ isActive: true }).distinct('_id'),
      MonthlyEmi.find({ month, status: 'failed' })
        .sort({ dueDate: 1, loanNumber: 1, _id: 1 })
        .limit(10)
        .lean(),
      getSettings()
    ]);

    const awaitingUpdateCount =
      activeCustomerIds.length > 0
        ? await MonthlyEmi.countDocuments({
            status: 'pending',
            dueDate: { $lte: today },
            customerId: { $in: activeCustomerIds }
          })
        : 0;

    const totals = paymentTotals[0] || { recoveredAmount: 0, chargesCollected: 0 };

    const customerIds = [...new Set(recentFailed.map((e) => String(e.customerId)))];
    const customers =
      customerIds.length > 0
        ? await Customer.find({ _id: { $in: customerIds } }, 'name').lean()
        : [];
    const customerNameById = new Map(
      customers.map((c) => [String(c._id), c.name || ''])
    );

    const recentFailedMapped = recentFailed.map((e) => {
      const lateDays = computeLateDays(e.dueDate, today, settings.graceDays);
      const breakdown = computeBreakdown({
        emi: e.amount,
        lateDays,
        settings,
        adjustment: e.adjustment || null
      });
      return {
        emiId: String(e._id),
        customerId: String(e.customerId),
        customerName: customerNameById.get(String(e.customerId)) || '',
        loanNumber: e.loanNumber,
        dueDate: formatUtcDate(e.dueDate),
        lateDays,
        total: breakdown.total
      };
    });

    res.status(200).json({
      success: true,
      data: {
        month,
        failedCount,
        pendingCount,
        recoveredAmount: totals.recoveredAmount,
        chargesCollected: totals.chargesCollected,
        reviewCount,
        awaitingUpdateCount,
        recentFailed: recentFailedMapped
      }
    });
  })
);

export default router;
