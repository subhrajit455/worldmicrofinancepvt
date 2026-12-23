import multer from 'multer';
import { Router } from 'express';
import * as customerController from '../../controllers/admin/customerController.js';
import { authAdmin } from '../../middleware/authAdmin.js';
import { requireJsonContentType } from '../../middleware/requireJson.js';
import { validate } from '../../middleware/validate.js';
import { AppError } from '../../utils/appError.js';
import { asyncHandler } from '../../utils/asyncHandler.js';
import {
  bulkUploadQueryValidator,
  bulkUpdateCustomerMonthsStatusValidator,
  createCustomerValidator,
  customerIdValidator,
  generateCustomerEmisValidator,
  listCustomersValidator,
  updateCustomerMonthEmiStatusValidator,
  updateCustomerValidator
} from '../../validators/customerValidator.js';

const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_UPLOAD_BYTES,
    files: 1
  }
});

function handleSingleFileUpload(req, res, next) {
  upload.single('file')(req, res, (err) => {
    if (err instanceof multer.MulterError) {
      if (err.code === 'LIMIT_FILE_SIZE') {
        next(new AppError(400, 'VALIDATION_ERROR', 'File size must not exceed 5 MB'));
        return;
      }
      if (err.code === 'LIMIT_UNEXPECTED_FILE') {
        next(new AppError(400, 'VALIDATION_ERROR', 'Upload field must be named "file"'));
        return;
      }
      next(new AppError(400, 'VALIDATION_ERROR', err.message));
      return;
    }
    if (err) {
      next(err);
      return;
    }
    if (!req.file) {
      next(new AppError(400, 'VALIDATION_ERROR', 'Please attach a .xlsx or .csv file'));
      return;
    }
    next();
  });
}

const router = Router();

router.use(asyncHandler(authAdmin));

router.get(
  '/bulk-upload/template',
  validate(),
  asyncHandler(customerController.downloadTemplate)
);

router.post(
  '/bulk-upload',
  handleSingleFileUpload,
  validate(bulkUploadQueryValidator),
  asyncHandler(customerController.bulkUpload)
);

router.get(
  '/',
  validate(listCustomersValidator),
  asyncHandler(customerController.listCustomers)
);

router.post(
  '/',
  requireJsonContentType,
  validate(createCustomerValidator),
  asyncHandler(customerController.createCustomer)
);

router.get(
  '/:id',
  validate(customerIdValidator),
  asyncHandler(customerController.getCustomer)
);

router.get(
  '/:id/breakdown',
  validate(customerIdValidator),
  asyncHandler(customerController.getCustomerBreakdown)
);

router.post(
  '/:id/emis/generate',
  requireJsonContentType,
  validate(generateCustomerEmisValidator),
  asyncHandler(customerController.generateCustomerEmis)
);

router.put(
  '/:id/emis/bulk-status',
  requireJsonContentType,
  validate(bulkUpdateCustomerMonthsStatusValidator),
  asyncHandler(customerController.bulkUpdateCustomerMonthsStatus)
);

router.put(
  '/:id/emis/:month/status',
  requireJsonContentType,
  validate(updateCustomerMonthEmiStatusValidator),
  asyncHandler(customerController.updateCustomerMonthEmiStatus)
);

router.put(
  '/:id',
  requireJsonContentType,
  validate(updateCustomerValidator),
  asyncHandler(customerController.updateCustomer)
);

router.delete(
  '/:id',
  validate(customerIdValidator),
  asyncHandler(customerController.deleteCustomer)
);

export default router;
