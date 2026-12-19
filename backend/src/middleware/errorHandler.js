import { env } from '../config/env.js';

export function errorHandler(err, req, res, _next) {
  if (err instanceof SyntaxError && err.status === 400 && 'body' in err) {
    res.status(400).json({
      success: false,
      error: {
        code: 'VALIDATION_ERROR',
        message: 'Invalid JSON request body'
      }
    });
    return;
  }

  const statusCode =
    Number.isInteger(err.statusCode) && err.statusCode >= 400 ? err.statusCode : 500;

  const isServerError = statusCode >= 500;
  const code = err.code || (isServerError ? 'INTERNAL_ERROR' : 'REQUEST_ERROR');
  const message = err.message || 'An unexpected error occurred';
  const safePath = (req.originalUrl || req.url || '').split('?')[0];

  if (isServerError) {
    const stackSuffix =
      env.NODE_ENV === 'development' && err.stack
        ? ` | ${err.stack.replace(/\r?\n/g, ' ')}`
        : '';
    console.error(`${req.method} ${safePath} [${code}] ${message}${stackSuffix}`);
  }

  res.status(statusCode).json({
    success: false,
    error: {
      code,
      message:
        isServerError && env.NODE_ENV === 'production'
          ? 'An unexpected error occurred'
          : message,
      ...(err.details ? { details: err.details } : {})
    }
  });
}
