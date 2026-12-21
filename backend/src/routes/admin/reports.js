import { Router } from 'express';
import { authAdmin } from '../../middleware/authAdmin.js';
import { validate } from '../../middleware/validate.js';
import { reportExportRateLimiter } from '../../middleware/reportRateLimit.js';
import { asyncHandler } from '../../utils/asyncHandler.js';
import { exportReportValidator } from '../../validators/paymentValidator.js';
import * as reportService from '../../services/reportService.js';
import { logActivity } from '../../services/activityLogger.js';

const router = Router();

router.use(asyncHandler(authAdmin));

router.get(
  '/export',
  validate(exportReportValidator),
  reportExportRateLimiter,
  asyncHandler(async (req, res) => {
    const { type, format, month, from, to } = req.query;

    const report = await reportService.prepareReport({
      type,
      format,
      month,
      from,
      to
    });

    await logActivity({
      req,
      actor: req.admin,
      action: 'report.export',
      entity: 'report',
      entityId: null,
      after: {
        type,
        format,
        period: report.period,
        rowCount: report.rowCount
      }
    });

    res.setHeader('Content-Type', report.mimeType);
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="${report.filename}"`
    );

    try {
      await report.writeToStream(res);
    } catch (err) {
      console.error(`Report stream failed (${report.filename}): ${err.message}`);
      if (!res.writableEnded) {
        res.end();
      }
    }
  })
);

export default router;
