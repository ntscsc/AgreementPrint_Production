import { IOtpProvider } from './otp-provider.interface';
import { AppError } from '../../utils/AppError';
import logger from '../../utils/logger';

export interface Msg91Config {
  authKey: string;
  templateId: string;
  otpVariable: string;
}

/**
 * MSG91 Flow API OTP provider (India SMS).
 * Requires an approved DLT SMS template in MSG91 containing a variable for the OTP.
 */
export class Msg91OtpProvider implements IOtpProvider {
  constructor(
    private readonly cfg: Msg91Config,
    private readonly fetchImpl: typeof fetch = fetch
  ) {}

  async sendOtp(mobileNumber: string, otp: string): Promise<void> {
    const mobiles = mobileNumber.replace(/\D/g, ''); // +91XXXXXXXXXX -> 91XXXXXXXXXX
    const response = await this.fetchImpl('https://control.msg91.com/api/v5/flow/', {
      method: 'POST',
      headers: {
        authkey: this.cfg.authKey,
        'content-type': 'application/json',
        accept: 'application/json',
      },
      body: JSON.stringify({
        template_id: this.cfg.templateId,
        short_url: '0',
        recipients: [{ mobiles, [this.cfg.otpVariable]: otp }],
      }),
    });
    if (!response.ok) {
      logger.error('MSG91 OTP send failed', { status: response.status });
      throw new AppError('Unable to send OTP at this time', 502, 'OTP_DELIVERY_FAILED');
    }
  }
}
