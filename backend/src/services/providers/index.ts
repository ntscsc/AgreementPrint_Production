import config from '../../config/env';
import { IOtpProvider } from './otp-provider.interface';
import { ConsoleOtpProvider } from './console-otp.provider';
import { Msg91OtpProvider } from './msg91-otp.provider';
import { GoogleOAuthProvider, HttpGoogleOAuthProvider } from './google-oauth.provider';
import { PaymentGateway, RazorpayGateway } from './razorpay.gateway';
import { NotificationSender, LoggingNotificationSender } from './notification.provider';

/**
 * Central registry for external-service providers. Production implementations are chosen
 * from configuration; tests replace them with fakes via the setters.
 */
const createOtpProvider = (): IOtpProvider =>
  config.otpProvider === 'msg91'
    ? new Msg91OtpProvider({
        authKey: config.msg91.authKey,
        templateId: config.msg91.otpTemplateId,
        otpVariable: config.msg91.otpVariable,
      })
    : new ConsoleOtpProvider();

let otpProvider: IOtpProvider = createOtpProvider();
let googleProvider: GoogleOAuthProvider = new HttpGoogleOAuthProvider({
  clientId: config.googleClientId,
  clientSecret: config.googleClientSecret,
  redirectUri: config.googleRedirectUri,
});
let paymentGateway: PaymentGateway = new RazorpayGateway({
  keyId: config.razorpay.keyId,
  keySecret: config.razorpay.keySecret,
  allowLive: config.razorpay.allowLive,
  nodeEnv: config.nodeEnv,
});
let notificationSender: NotificationSender = new LoggingNotificationSender();

export const providers = {
  getOtpProvider: (): IOtpProvider => otpProvider,
  setOtpProvider: (p: IOtpProvider): void => {
    otpProvider = p;
  },
  getGoogleProvider: (): GoogleOAuthProvider => googleProvider,
  setGoogleProvider: (p: GoogleOAuthProvider): void => {
    googleProvider = p;
  },
  getPaymentGateway: (): PaymentGateway => paymentGateway,
  setPaymentGateway: (p: PaymentGateway): void => {
    paymentGateway = p;
  },
  getNotificationSender: (): NotificationSender => notificationSender,
  setNotificationSender: (p: NotificationSender): void => {
    notificationSender = p;
  },
};
