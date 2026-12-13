import crypto from 'crypto';
import config from '../config/env';

/**
 * OTP utility functions
 * Handles OTP generation, hashing, and verification
 */

/**
 * Generate a random numeric OTP
 */
export const generateOtp = (length: number = 6): string => {
  const digits = '0123456789';
  let otp = '';

  for (let i = 0; i < length; i++) {
    const randomIndex = crypto.randomInt(0, digits.length);
    otp += digits[randomIndex];
  }

  return otp;
};

/**
 * Hash OTP for secure storage
 * Uses SHA-256 with salt
 */
export const hashOtp = (otp: string): string => {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto
    .createHash('sha256')
    .update(otp + salt)
    .digest('hex');

  return `${salt}:${hash}`;
};

/**
 * Verify OTP against stored hash
 */
export const verifyOtp = (otp: string, storedHash: string): boolean => {
  try {
    const [salt, hash] = storedHash.split(':');

    if (!salt || !hash) {
      return false;
    }

    const computedHash = crypto
      .createHash('sha256')
      .update(otp + salt)
      .digest('hex');

    return hash === computedHash;
  } catch {
    return false;
  }
};

/**
 * Calculate OTP expiration time
 */
export const getOtpExpiryTime = (): Date => {
  const now = new Date();
  now.setSeconds(now.getSeconds() + config.OTP_EXPIRY_SECONDS);
  return now;
};

/**
 * Check if OTP has expired
 */
export const isOtpExpired = (expiresAt: Date): boolean => {
  return new Date() > expiresAt;
};
