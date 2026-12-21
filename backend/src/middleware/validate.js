import { z } from 'zod';
import { AppError } from '../utils/appError.js';

const emptyStrict = z.object({}).strict();

function normalizeInput(value) {
  if (value === undefined || value === null) {
    return {};
  }
  if (typeof value === 'object' && Object.getPrototypeOf(value) === null) {
    return { ...value };
  }
  return value;
}

export function validate(schemas = {}) {
  const { rawBody = false } = schemas;

  return function validateRequest(req, _res, next) {
    const details = [];

    for (const target of ['params', 'query', 'body']) {
      if (target === 'body' && rawBody) {
        continue;
      }
      const schema = schemas[target] || emptyStrict;
      const input =
        target === 'body' ? normalizeInput(req[target]) : req[target];
      const parsed = schema.safeParse(input);
      if (!parsed.success) {
        for (const issue of parsed.error.issues) {
          details.push({
            field: issue.path.join('.') || target,
            message: issue.message
          });
        }
      } else {
        req[target] = parsed.data;
      }
    }

    if (details.length > 0) {
      next(new AppError(400, 'VALIDATION_ERROR', details[0].message, details));
      return;
    }

    next();
  };
}
