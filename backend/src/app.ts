import express, { Application } from 'express';
import cors from 'cors';
import helmet from 'helmet';
import morgan from 'morgan';
import config from './config/env';
import corsOptions from './config/cors';
import routes from './routes';
import { errorHandler, notFoundHandler } from './middleware/errorHandler';

const app: Application = express();

// Behind a reverse proxy / load balancer, trust X-Forwarded-* so req.ip and rate limiting work
if (config.trustProxy) {
  app.set('trust proxy', 1);
}
app.disable('x-powered-by');

// Security headers
app.use(helmet());

// CORS (explicit allow-list; wildcard rejected in production by env validation)
app.use(cors(corsOptions));

// OAuth callbacks put credentials in the query string. Log only the request path.
morgan.token('url', (req) => (req as express.Request).originalUrl.split('?')[0]);

// Request logging
if (config.nodeEnv === 'development') {
  app.use(morgan('dev'));
} else if (config.nodeEnv === 'production') {
  app.use(
    morgan('combined', {
      skip: (req) => req.path === `/api/${config.apiVersion}/analytics/visit`,
    }),
  );
}

// Razorpay webhooks need the exact raw body for signature verification
app.use(
  `/api/${config.apiVersion}/payments/razorpay/webhook`,
  express.raw({ type: '*/*', limit: '1mb' }),
  (req, _res, next) => {
    if (Buffer.isBuffer(req.body)) {
      req.rawBody = req.body;
      req.body = {};
    }
    next();
  },
);

// Body parsing (JSON APIs are small; file uploads go through multer with their own limits)
app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: false, limit: '1mb' }));

// API Routes
app.use('/api', routes);

// 404 Handler - must be after all routes
app.use(notFoundHandler);

// Global error handler - must be last
app.use(errorHandler);

export default app;
