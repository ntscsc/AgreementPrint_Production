import dotenv from 'dotenv';
import path from 'path';
import { z } from 'zod';

// Load environment variables from .env file
dotenv.config({ path: path.join(__dirname, '../../.env') });

// Environment variable validation schema
const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  PORT: z.string().default('5000'),
  API_VERSION: z.string().default('v1'),

  // Database
  DATABASE_URL: z.string().min(1, 'DATABASE_URL is required'),

  // Frontend
  FRONTEND_URL: z.string().url().default('http://localhost:3000'),
  ALLOWED_ORIGINS: z.string().default('http://localhost:3000'),

  // JWT
  JWT_SECRET: z.string().min(32, 'JWT_SECRET must be at least 32 characters'),
  JWT_EXPIRES_IN: z.string().default('15m'), // Short-lived access token
  JWT_REFRESH_SECRET: z.string().min(32, 'JWT_REFRESH_SECRET must be at least 32 characters'),
  JWT_REFRESH_EXPIRES_IN: z.string().default('30d'),

  // OTP Configuration
  OTP_LENGTH: z.string().default('6'),
  OTP_EXPIRY_SECONDS: z.string().default('300'), // 5 minutes
  OTP_MAX_ATTEMPTS: z.string().default('3'),
  OTP_RESEND_COOLDOWN_SECONDS: z.string().default('60'), // 1 minute

  // OTP delivery provider: "console" (development/test only) or "msg91"
  OTP_PROVIDER: z.enum(['console', 'msg91']).default('console'),
  MSG91_AUTH_KEY: z.string().optional(),
  MSG91_OTP_TEMPLATE_ID: z.string().optional(),
  MSG91_OTP_VARIABLE: z.string().default('otp'),

  // Google OAuth (optional - Google login is disabled until configured)
  GOOGLE_CLIENT_ID: z.string().optional(),
  GOOGLE_CLIENT_SECRET: z.string().optional(),
  GOOGLE_REDIRECT_URI: z.string().optional(),

  // Razorpay (optional - payment endpoints return 503 until configured)
  RAZORPAY_KEY_ID: z.string().optional(),
  RAZORPAY_KEY_SECRET: z.string().optional(),
  RAZORPAY_WEBHOOK_SECRET: z.string().optional(),
  RAZORPAY_ALLOW_LIVE: z.enum(['true', 'false']).default('false'),

  // File Upload
  STORAGE_PROVIDER: z.enum(['local', 'supabase']).default('local'),
  SUPABASE_URL: z.union([z.literal(''), z.string().url()]).optional(),
  SUPABASE_SECRET_KEY: z.string().optional(),
  SUPABASE_STORAGE_BUCKET: z.literal('agreementprint-files').default('agreementprint-files'),
  UPLOAD_DIR: z.string().default('uploads'),
  MAX_FILE_SIZE: z
    .string()
    .regex(/^[1-9]\d*$/)
    .default('5242880'),

  // Rate limiting (requests per window per client IP)
  RATE_LIMIT_WINDOW_SECONDS: z.string().default('900'),
  RATE_LIMIT_AUTH_MAX: z.string().default('20'),

  // Application
  APP_URL: z.string().url().default('http://localhost:5000'),
  TRUST_PROXY: z.string().default('false'),
});

// Validate environment variables
const parseEnv = () => {
  try {
    return envSchema.parse(process.env);
  } catch (error) {
    if (error instanceof z.ZodError) {
      const missingVars = error.errors.map((err) => `${err.path.join('.')}: ${err.message}`);
      throw new Error(`Environment validation failed:\n${missingVars.join('\n')}`);
    }
    throw error;
  }
};

const env = parseEnv();
if (
  env.STORAGE_PROVIDER === 'supabase' &&
  (!env.SUPABASE_URL?.startsWith('https://') ||
    !env.SUPABASE_SECRET_KEY ||
    Number(env.MAX_FILE_SIZE) > 10485760)
) {
  throw new Error('Supabase storage requires HTTPS URL, server secret and MAX_FILE_SIZE <= 10 MB');
}

/**
 * Production safety checks. Fail fast on configuration that is unsafe in production.
 */
const assertProductionSafety = (): void => {
  if (env.NODE_ENV !== 'production') return;
  const problems: string[] = [];
  if (env.STORAGE_PROVIDER !== 'supabase')
    problems.push('Production requires persistent Supabase storage');
  const origins = env.ALLOWED_ORIGINS.split(',').map((o) => o.trim());
  if (origins.some((o) => o === '*' || o === '')) {
    problems.push('ALLOWED_ORIGINS must list explicit origins in production (no "*")');
  }
  if (env.OTP_PROVIDER === 'console') {
    problems.push('OTP_PROVIDER=console is not allowed in production');
  }
  if (env.OTP_PROVIDER === 'msg91' && (!env.MSG91_AUTH_KEY || !env.MSG91_OTP_TEMPLATE_ID)) {
    problems.push('MSG91_AUTH_KEY and MSG91_OTP_TEMPLATE_ID are required when OTP_PROVIDER=msg91');
  }
  if (env.JWT_SECRET === env.JWT_REFRESH_SECRET) {
    problems.push('JWT_SECRET and JWT_REFRESH_SECRET must differ');
  }
  if (env.RAZORPAY_KEY_ID?.startsWith('rzp_live_') && env.RAZORPAY_ALLOW_LIVE !== 'true') {
    problems.push('Live Razorpay keys require explicit RAZORPAY_ALLOW_LIVE=true');
  }
  const googleValues = [env.GOOGLE_CLIENT_ID, env.GOOGLE_CLIENT_SECRET, env.GOOGLE_REDIRECT_URI];
  if (googleValues.some(Boolean)) {
    if (!googleValues.every(Boolean))
      problems.push('Configure all three Google OAuth variables or leave all empty');
    try {
      const callback = new URL(env.GOOGLE_REDIRECT_URI || '');
      if (
        callback.protocol !== 'https:' ||
        ['localhost', '127.0.0.1', '[::1]'].includes(callback.hostname)
      )
        problems.push('Production Google OAuth callback requires a public HTTPS URL');
    } catch {
      problems.push('GOOGLE_REDIRECT_URI must be a valid production HTTPS callback URL');
    }
  }
  if (problems.length > 0) {
    throw new Error(`Unsafe production configuration:\n${problems.join('\n')}`);
  }
};

assertProductionSafety();

export const config = {
  // Server
  nodeEnv: env.NODE_ENV,
  port: parseInt(env.PORT, 10),
  apiVersion: env.API_VERSION,

  // Database
  databaseUrl: env.DATABASE_URL,

  // Frontend
  frontendUrl: env.FRONTEND_URL,
  allowedOrigins: env.ALLOWED_ORIGINS.split(',').map((origin) => origin.trim()),

  // JWT
  jwtSecret: env.JWT_SECRET,
  jwtExpiresIn: env.JWT_EXPIRES_IN,
  jwtRefreshSecret: env.JWT_REFRESH_SECRET,
  jwtRefreshExpiresIn: env.JWT_REFRESH_EXPIRES_IN,

  // OTP
  OTP_LENGTH: parseInt(env.OTP_LENGTH, 10),
  OTP_EXPIRY_SECONDS: parseInt(env.OTP_EXPIRY_SECONDS, 10),
  OTP_MAX_ATTEMPTS: parseInt(env.OTP_MAX_ATTEMPTS, 10),
  OTP_RESEND_COOLDOWN_SECONDS: parseInt(env.OTP_RESEND_COOLDOWN_SECONDS, 10),

  otpProvider: env.OTP_PROVIDER,
  msg91: {
    authKey: env.MSG91_AUTH_KEY || '',
    otpTemplateId: env.MSG91_OTP_TEMPLATE_ID || '',
    otpVariable: env.MSG91_OTP_VARIABLE,
  },

  // Google OAuth
  googleClientId: env.GOOGLE_CLIENT_ID || '',
  googleClientSecret: env.GOOGLE_CLIENT_SECRET || '',
  googleRedirectUri: env.GOOGLE_REDIRECT_URI || '',

  // Razorpay
  razorpay: {
    keyId: env.RAZORPAY_KEY_ID || '',
    keySecret: env.RAZORPAY_KEY_SECRET || '',
    webhookSecret: env.RAZORPAY_WEBHOOK_SECRET || '',
    allowLive: env.RAZORPAY_ALLOW_LIVE === 'true',
  },

  // File Upload (resolved to an absolute directory)
  storage: {
    provider: env.STORAGE_PROVIDER,
    url: env.SUPABASE_URL || '',
    secret: env.SUPABASE_SECRET_KEY || '',
    bucket: env.SUPABASE_STORAGE_BUCKET,
  },
  upload: {
    dir: path.resolve(process.cwd(), env.UPLOAD_DIR),
    maxFileSize: parseInt(env.MAX_FILE_SIZE, 10),
  },

  rateLimit: {
    windowSeconds: parseInt(env.RATE_LIMIT_WINDOW_SECONDS, 10),
    authMax: parseInt(env.RATE_LIMIT_AUTH_MAX, 10),
  },

  // Application
  appUrl: env.APP_URL,
  trustProxy: env.TRUST_PROXY === 'true',
};

export default config;
