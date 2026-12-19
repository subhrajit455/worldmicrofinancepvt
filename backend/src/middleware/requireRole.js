import { AppError } from '../utils/appError.js';

export function requireRole(...roles) {
  return function roleGuard(req, _res, next) {
    if (!req.admin) {
      next(new AppError(401, 'UNAUTHENTICATED', 'Authentication required'));
      return;
    }
    if (!roles.includes(req.admin.role)) {
      next(new AppError(403, 'FORBIDDEN', 'You do not have permission to perform this action'));
      return;
    }
    next();
  };
}
