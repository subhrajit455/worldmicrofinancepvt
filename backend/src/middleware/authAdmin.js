import { AdminUser } from '../models/AdminUser.js';
import { verifyAdminJwt } from '../services/authService.js';
import { AppError } from '../utils/appError.js';

const PASSWORD_CHANGE_ALLOWED = new Set([
  'GET /auth/me',
  'POST /auth/change-password',
  'POST /auth/logout'
]);

export async function authAdmin(req, _res, next) {
  const token = req.cookies?.admin_session;
  if (!token) {
    next(new AppError(401, 'UNAUTHENTICATED', 'Authentication required'));
    return;
  }

  let payload;
  try {
    payload = verifyAdminJwt(token, 'admin_session');
  } catch {
    next(new AppError(401, 'UNAUTHENTICATED', 'Authentication required'));
    return;
  }

  const user = await AdminUser.findById(payload.sub);
  if (!user || !user.isActive) {
    next(new AppError(401, 'UNAUTHENTICATED', 'Authentication required'));
    return;
  }

  if (user.passwordChangedAt) {
    const changedSec = Math.floor(user.passwordChangedAt.getTime() / 1000);
    if (!payload.iat || payload.iat < changedSec) {
      next(new AppError(401, 'UNAUTHENTICATED', 'Session expired. Please sign in again.'));
      return;
    }
  }

  if (user.mustChangePassword) {
    const subPath = `${req.baseUrl}${req.path}`.replace(/^\/api\/admin/, '');
    const key = `${req.method.toUpperCase()} ${subPath}`;
    if (!PASSWORD_CHANGE_ALLOWED.has(key)) {
      next(
        new AppError(
          403,
          'PASSWORD_CHANGE_REQUIRED',
          'You must change your password before accessing this resource'
        )
      );
      return;
    }
  }

  req.admin = user;
  next();
}
