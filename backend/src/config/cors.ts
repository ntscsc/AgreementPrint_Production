import { CorsOptions } from 'cors';
import config from './env';

const isLocalhostOrigin = (origin: string): boolean => {
  try {
    const { hostname } = new URL(origin);
    return hostname === 'localhost' || hostname === '127.0.0.1';
  } catch {
    return false;
  }
};

const corsOptions: CorsOptions = {
  origin: (origin, callback) => {
    // Requests without an Origin header (server-to-server, curl, Razorpay webhooks) are not
    // subject to CORS; authentication still applies.
    if (!origin) {
      return callback(null, true);
    }

    // Explicit allow-list (production never allows "*": enforced in env validation)
    if (config.allowedOrigins.includes(origin)) {
      return callback(null, true);
    }

    // In development only, allow localhost origins on any port
    if (config.nodeEnv === 'development' && isLocalhostOrigin(origin)) {
      return callback(null, true);
    }

    callback(new Error('Not allowed by CORS'));
  },
  credentials: true,
  optionsSuccessStatus: 200,
};

export default corsOptions;
