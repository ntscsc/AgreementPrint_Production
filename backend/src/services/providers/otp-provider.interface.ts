/**
 * OTP Provider Interface
 * Abstraction for sending OTPs via SMS or other channels
 */

export interface IOtpProvider {
  /**
   * Send an OTP to the specified mobile number
   * @param mobileNumber - E.164 formatted mobile number
   * @param otp - The OTP code to send
   * @returns Promise that resolves when OTP is sent
   */
  sendOtp(mobileNumber: string, otp: string): Promise<void>;
}
