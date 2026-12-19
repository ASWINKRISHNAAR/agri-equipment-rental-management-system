import { forbidden, unauthorized } from '../utils/httpError.js';

export function authorizeRole(...allowedRoles) {
  return (req, res, next) => {
    if (!req.auth) return next(unauthorized());
    if (!allowedRoles.includes(req.auth.role)) return next(forbidden('Insufficient permissions'));
    return next();
  };
}