import { HttpError } from '../utils/httpError.js';

const databaseErrors = {
  '23505': [409, 'DUPLICATE', 'A record with that value already exists'],
  '23503': [422, 'INVALID_REFERENCE', 'A referenced record does not exist'],
  '23514': [422, 'RULE_VIOLATION', 'The data violates a business rule'],
  '23P01': [409, 'SLOT_CONFLICT', 'The requested time slot is already occupied'],
  '22P02': [400, 'BAD_REQUEST', 'A value has an invalid format'],
};

export function notFoundHandler(req, res, next) {
  next(new HttpError(404, 'NOT_FOUND', `Route ${req.method} ${req.originalUrl} not found`));
}

export function errorHandler(error, req, res, next) {
  if (res.headersSent) return next(error);

  let status = 500;
  let code = 'INTERNAL_ERROR';
  let message = 'An unexpected error occurred';
  let fields;

  if (error instanceof HttpError) {
    ({ status, code, message, fields } = error);
  } else if (databaseErrors[error.code]) {
    [status, code, message] = databaseErrors[error.code];
  } else if (error.type === 'entity.parse.failed') {
    status = 400;
    code = 'BAD_REQUEST';
    message = 'Request body contains invalid JSON';
  } else if (error.type === 'entity.too.large') {
    status = 413;
    code = 'PAYLOAD_TOO_LARGE';
    message = 'Request body exceeds the 1mb limit';
  }

  if (status >= 500) console.error(error);
  const payload = { error: { code, message } };
  if (fields) payload.error.fields = fields;
  res.status(status).json(payload);
}