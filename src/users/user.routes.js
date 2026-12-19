import { Router } from 'express';
import { asyncHandler } from '../utils/asyncHandler.js';
import { authenticate } from '../middleware/authenticate.js';
import { authorizeRole } from '../middleware/authorizeRole.js';
import { validate } from '../middleware/validate.js';
import { userService } from './user.service.js';
import { createUserController } from './user.controller.js';
import { listUsersSchema, staffCreateSchema } from '../auth/auth.schemas.js';

export function createUserRouter({ service = userService, authMiddleware = authenticate } = {}) {
  const router = Router();
  const controller = createUserController(service);

  router.post('/', authMiddleware, authorizeRole('admin'), validate({ body: staffCreateSchema }, { status: 422 }), asyncHandler(controller.create));
  router.get('/', authMiddleware, authorizeRole('admin'), validate({ query: listUsersSchema }, { status: 422 }), asyncHandler(controller.list));

  return router;
}