import jwt from 'jsonwebtoken';
import { config } from '../config/index.js';
import { unauthorized } from '../utils/httpError.js';
import { authRepository } from '../auth/auth.repository.js';

export function createAuthenticate({ repository = authRepository, verifier = jwt, secret = config.JWT_SECRET } = {}) {
  return async function authenticate(req, res, next) {
    const [scheme, token, extra] = (req.get('authorization') ?? '').split(' ');
    if (scheme !== 'Bearer' || !token || extra) return next(unauthorized());

    let claims;
    try {
      claims = verifier.verify(token, secret, { algorithms: ['HS256'] });
      if (typeof claims.sub !== 'string' || !/^\d+$/.test(claims.sub)) throw new Error('Invalid subject');
    } catch {
      return next(unauthorized('Invalid or expired authentication token'));
    }

    const user = await repository.findById(claims.sub);
    if (!user || !user.active) return next(unauthorized());
    req.auth = user;
    return next();
  };
}

export const authenticate = createAuthenticate();