import { AppError } from '../utils/appError.js';

export function validate(schemas) {
  return function validateRequest(req, _res, next) {
    const details = [];

    for (const target of ['params', 'query', 'body']) {
      const schema = schemas[target];
      if (!schema) {
        continue;
      }
      const parsed = schema.safeParse(req[target]);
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
