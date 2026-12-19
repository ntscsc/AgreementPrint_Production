/**
 * Console OTP Provider
 * Development implementation that logs OTPs to console
 * DO NOT USE IN PRODUCTION
 */

import { IOtpProvider } from './otp-provider.interface';
import { logger } from '../../utils/logger';

export class ConsoleOtpProvider implements IOtpProvider {
  async sendOtp(mobileNumber: string, otp: string): Promise<void> {
    logger.info(
      `[DEV MODE] OTP for ${mobileNumber}: ${otp} (This would be sent via SMS in production)`,
    );
    // In development, we just log the OTP
    // In production, replace this with actual SMS provider (Twilio, AWS SNS, etc.)
  }
}
