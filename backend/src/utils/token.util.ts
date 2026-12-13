import crypto from 'crypto';
import jwt, { SignOptions } from 'jsonwebtoken';
import config from '../config/env';

/** Sign a short-lived access token with the configured lifetime. */
export const signAccessToken = (payload: Record<string, string | null>): string =>
  jwt.sign(payload, config.jwtSecret, {
    expiresIn: config.jwtExpiresIn as SignOptions['expiresIn'],
  });

/** Opaque random refresh token; only its SHA-256 hash is stored. */
export const createOpaqueToken = (): { value: string; hash: string } => {
  const value = crypto.randomBytes(32).toString('hex');
  return { value, hash: hashOpaqueToken(value) };
};

export const hashOpaqueToken = (value: string): string =>
  crypto.createHash('sha256').update(value).digest('hex');

/** Parse durations like "30d", "12h", "15m", "60s" into milliseconds. */
export const durationToMs = (value: string, fallbackMs: number): number => {
  const match = /^(\d+)\s*([smhd])$/.exec(value.trim());
  if (!match) return fallbackMs;
  const n = parseInt(match[1], 10);
  const unit = { s: 1000, m: 60000, h: 3600000, d: 86400000 }[match[2] as 's' | 'm' | 'h' | 'd'];
  return n * unit;
};

export const refreshTokenExpiry = (): Date =>
  new Date(Date.now() + durationToMs(config.jwtRefreshExpiresIn, 30 * 86400000));
