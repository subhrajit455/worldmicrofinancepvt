import { rateLimit } from 'express-rate-limit';
import { normalizeLoanNumber } from '../utils/normalizers.js';

const IP_WINDOW_MS = 10 * 60 * 1000;
const LOAN_WINDOW_MS = 60 * 60 * 1000;

function retryAfter(req, res, windowMs) {
  const resetTime = req.rateLimit?.resetTime;
  const seconds = resetTime
    ? Math.max(1, Math.ceil((resetTime.getTime() - Date.now()) / 1000))
    : Math.ceil(windowMs / 1000);
  res.setHeader('Retry-After', String(seconds));
  res.status(429).json({
    success: false,
    error: {
      code: 'RATE_LIMITED',
      message: 'Too many requests. Please try again later.'
    }
  });
}

function makeLimiter({ windowMs, limit, keyGenerator }) {
  return rateLimit({
    windowMs,
    limit,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    keyGenerator,
    handler: (req, res) => retryAfter(req, res, windowMs)
  });
}

export const ipLookupRateLimiter = makeLimiter({
  windowMs: IP_WINDOW_MS,
  limit: 10,
  keyGenerator: (req) => req.clientIp || 'unknown'
});

export const loanLookupRateLimiter = makeLimiter({
  windowMs: LOAN_WINDOW_MS,
  limit: 5,
  keyGenerator: (req) => `loan:${normalizeLoanNumber(req.body?.loanNumber)}`
});

export const ipVerifyRateLimiter = makeLimiter({
  windowMs: IP_WINDOW_MS,
  limit: 10,
  keyGenerator: (req) => req.clientIp || 'unknown'
});

export const loanResendRateLimiter = makeLimiter({
  windowMs: LOAN_WINDOW_MS,
  limit: 3,
  keyGenerator: (req) => `loan:${normalizeLoanNumber(req.body?.loanNumber)}`
});

export const customerCreateOrderRateLimiter = makeLimiter({
  windowMs: IP_WINDOW_MS,
  limit: 10,
  keyGenerator: (req) => `customer:${req.payCustomer?._id || 'unknown'}`
});
