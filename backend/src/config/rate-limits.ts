import { Request } from 'express';
import config from './env';
import { createRateLimiter } from '../middleware/rate-limit.middleware';

const windowMs = config.rateLimit.windowSeconds * 1000;

const bodyKey =
  (field: string) =>
  (req: Request): string => {
    const body = req.body as Record<string, unknown> | undefined;
    const value = body && typeof body[field] === 'string' ? (body[field] as string) : '';
    return `${req.ip}:${value.toLowerCase().replace(/\s/g, '')}`;
  };

/** Customer OTP request/verify: per IP + mobile number */
export const otpRateLimiter = createRateLimiter({
  name: 'otp',
  windowMs,
  max: config.rateLimit.authMax,
  keyGenerator: bodyKey('mobileNumber'),
});

/** Admin login: per IP + email */
export const adminLoginRateLimiter = createRateLimiter({
  name: 'admin-login',
  windowMs,
  max: config.rateLimit.authMax,
  keyGenerator: bodyKey('email'),
});

/** Token refresh and Google OAuth: per IP */
export const authGeneralRateLimiter = createRateLimiter({
  name: 'auth-general',
  windowMs,
  max: config.rateLimit.authMax * 5,
});

export const resetAllRateLimiters = (): void => {
  otpRateLimiter.reset();
  adminLoginRateLimiter.reset();
  authGeneralRateLimiter.reset();
};
