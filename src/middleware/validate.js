import { HttpError } from '../utils/httpError.js';

export function validate(schemas, { status = 400 } = {}) {
  return (req, res, next) => {
    const fields = [];
    const parsed = {};

    for (const key of ['body', 'query', 'params']) {
      if (!schemas[key]) continue;
      const result = schemas[key].safeParse(req[key]);
      if (result.success) {
        parsed[key] = result.data;
      } else {
        fields.push(...result.error.issues.map((issue) => ({
          field: [key, ...issue.path].join('.'),
          message: issue.message,
        })));
      }
    }

    if (fields.length) {
      return next(new HttpError(status, 'VALIDATION_ERROR', 'Request validation failed', fields));
    }

    Object.assign(req, parsed);
    return next();
  };
}