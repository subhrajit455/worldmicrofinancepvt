const ALLOWED_METHODS = 'GET,POST,PUT,PATCH,DELETE,OPTIONS';
const ALLOWED_HEADERS = 'Content-Type,Authorization';
const EXPOSED_HEADERS = 'Content-Disposition';
const MAX_AGE_SECONDS = '600';

/**
 * Parse and validate a comma-separated list of CORS origins into unique normalized origins.
 * Throws an Error on any invalid or non-http(s) origin.
 */
export function parseCorsOrigins(value = '') {
  const items = String(value)
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);

  const origins = [];
  for (const item of items) {
    let parsed;
    try {
      parsed = new URL(item);
    } catch {
      throw new Error(`Invalid CORS origin: ${item}`);
    }
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      throw new Error(`CORS origin must use http or https: ${item}`);
    }
    if (!origins.includes(parsed.origin)) {
      origins.push(parsed.origin);
    }
  }
  return origins;
}

/**
 * Create a CORS middleware bound to a list of normalized allowed origins.
 * Returns a no-op middleware when the allowlist is empty (same-origin only).
 */
export function createCorsMiddleware(origins = []) {
  const allowed = new Set(origins);

  return function corsMiddleware(req, res, next) {
    if (allowed.size === 0) {
      return next();
    }

    const origin = req.headers.origin;
    if (!origin) {
      return next();
    }

    res.vary('Origin');

    if (!allowed.has(origin)) {
      if (req.method === 'OPTIONS') {
        return res.status(403).json({
          error: {
            code: 'FORBIDDEN',
            message: 'CORS origin not allowed'
          }
        });
      }
      return next();
    }

    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Access-Control-Allow-Credentials', 'true');
    res.setHeader('Access-Control-Expose-Headers', EXPOSED_HEADERS);

    if (req.method === 'OPTIONS') {
      res.setHeader('Access-Control-Allow-Methods', ALLOWED_METHODS);
      res.setHeader('Access-Control-Allow-Headers', ALLOWED_HEADERS);
      res.setHeader('Access-Control-Max-Age', MAX_AGE_SECONDS);
      return res.status(204).end();
    }

    return next();
  };
}
