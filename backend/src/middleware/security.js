import helmet from 'helmet';
import { env } from '../config/env.js';

const isProdHttps =
  env.NODE_ENV === 'production' &&
  Boolean(env.APP_BASE_URL?.startsWith('https://'));

export const securityHeaders = helmet({
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      scriptSrc: ["'self'", 'https://checkout.razorpay.com'],
      frameSrc: ["'self'", 'https://checkout.razorpay.com', 'https://api.razorpay.com'],
      styleSrc: ["'self'", "'unsafe-inline'"],
      imgSrc: ["'self'", 'data:', 'https://cdn.razorpay.com'],
      fontSrc: ["'self'"],
      connectSrc: ["'self'", 'https://api.razorpay.com', 'https://lumberjack.razorpay.com'],
      objectSrc: ["'none'"],
      baseUri: ["'self'"],
      frameAncestors: ["'none'"],
      ...(isProdHttps ? {} : { upgradeInsecureRequests: null })
    }
  },
  referrerPolicy: { policy: 'no-referrer' },
  ...(env.CORS_ORIGINS.length > 0
    ? { crossOriginResourcePolicy: { policy: 'cross-origin' } }
    : {}),
  strictTransportSecurity:
    env.NODE_ENV === 'production'
      ? { maxAge: 31536000, includeSubDomains: true }
      : false
});

export function permissionsPolicyMiddleware(_req, res, next) {
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  next();
}

export function adminNoIndexMiddleware(req, res, next) {
  if (req.path.startsWith('/admin') || req.path.startsWith('/api/admin')) {
    res.setHeader('X-Robots-Tag', 'noindex');
  }
  next();
}
