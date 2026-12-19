import { AppError } from '../utils/appError.js';

const STATE_CHANGING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

export function requireJsonContentType(req, _res, next) {
  if (!STATE_CHANGING_METHODS.has(req.method.toUpperCase())) {
    next();
    return;
  }

  if (!req.is('application/json')) {
    next(
      new AppError(
        400,
        'VALIDATION_ERROR',
        'Content-Type must be application/json'
      )
    );
    return;
  }

  next();
}
