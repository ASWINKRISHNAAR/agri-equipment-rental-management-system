import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { asyncHandler } from '../utils/asyncHandler.js';
import { validate } from '../middleware/validate.js';
import { authenticate } from '../middleware/authenticate.js';
import { authService } from './auth.service.js';
import { createAuthController } from './auth.controller.js';
import { loginSchema, registerSchema } from './auth.schemas.js';

function createLoginLimiter() {
  return rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 5,
    standardHeaders: true,
    legacyHeaders: false,
    handler: (req, res) => res.status(429).json({
      error: { code: 'RATE_LIMITED', message: 'Too many login attempts; try again later' },
    }),
  });
}

export function createAuthRouter({ service = authService, authMiddleware = authenticate } = {}) {
  const router = Router();
  const controller = createAuthController(service);

  router.post('/register', validate({ body: registerSchema }, { status: 422 }), asyncHandler(controller.register));
  router.post('/login', createLoginLimiter(), validate({ body: loginSchema }, { status: 422 }), asyncHandler(controller.login));
  router.get('/me', authMiddleware, asyncHandler(controller.me));

  return router;
}