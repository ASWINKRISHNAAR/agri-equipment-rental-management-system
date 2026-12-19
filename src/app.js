import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import rateLimit from 'express-rate-limit';
import morgan from 'morgan';
import { config } from './config/index.js';
import healthRouter from './routes/health.js';
import { errorHandler, notFoundHandler } from './middleware/errorHandler.js';
import { authService } from './auth/auth.service.js';
import { createAuthRouter } from './auth/auth.routes.js';
import { authenticate } from './middleware/authenticate.js';
import { userService } from './users/user.service.js';
import { createUserRouter } from './users/user.routes.js';

export function createApp({ authenticationService = authService, usersService = userService, authMiddleware = authenticate } = {}) {
	const app = express();

	app.disable('x-powered-by');
	app.use(helmet());
	app.use(cors({ origin: config.CORS_ORIGIN }));
	app.use(express.json({ limit: '1mb' }));
	app.use(rateLimit({
		windowMs: 60_000,
		limit: 300,
		standardHeaders: true,
		legacyHeaders: false,
		handler: (req, res) => res.status(429).json({
			error: { code: 'RATE_LIMITED', message: 'Too many requests; try again shortly' },
		}),
	}));
	if (config.NODE_ENV === 'development') app.use(morgan('dev'));

	app.use('/api/health', healthRouter);
	app.use('/api/auth', createAuthRouter({ service: authenticationService, authMiddleware }));
	app.use('/api/users', createUserRouter({ service: usersService, authMiddleware }));
	app.use(notFoundHandler);
	app.use(errorHandler);

	return app;
}

export default createApp();