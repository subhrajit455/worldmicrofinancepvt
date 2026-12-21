import rateLimit from 'express-rate-limit';

const TEN_MINUTES_MS = 10 * 60 * 1000;
const ONE_HOUR_MS = 60 * 60 * 1000;

function createRateLimitHandler(windowMs, message) {
  return (req, res) => {
    const resetTime = req.rateLimit?.resetTime;
    const retryAfterSeconds = resetTime
      ? Math.max(1, Math.ceil((resetTime.getTime() - Date.now()) / 1000))
      : Math.ceil(windowMs / 1000);

    res.setHeader('Retry-After', String(retryAfterSeconds));
    res.status(429).json({
      success: false,
      error: {
        code: 'RATE_LIMITED',
        message
      }
    });
  };
}

export const reportExportRateLimiter = rateLimit({
  windowMs: TEN_MINUTES_MS,
  limit: 10,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  keyGenerator(req) {
    return `report:export:${String(req.admin?._id || 'unknown')}`;
  },
  handler: createRateLimitHandler(
    TEN_MINUTES_MS,
    'Too many export requests. Please try again later.'
  )
});

export const resendReceiptRateLimiter = rateLimit({
  windowMs: ONE_HOUR_MS,
  limit: 3,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  keyGenerator(req) {
    return `payment:resend:${String(req.params?.id || 'unknown')}`;
  },
  handler: createRateLimitHandler(
    ONE_HOUR_MS,
    'Too many resend attempts for this payment. Please try again later.'
  )
});

export const customerReceiptRateLimiter = rateLimit({
  windowMs: TEN_MINUTES_MS,
  limit: 10,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  keyGenerator(req) {
    return `pay:receipt:${String(req.payCustomer?._id || 'unknown')}`;
  },
  handler: createRateLimitHandler(
    TEN_MINUTES_MS,
    'Too many receipt downloads. Please try again later.'
  )
});
