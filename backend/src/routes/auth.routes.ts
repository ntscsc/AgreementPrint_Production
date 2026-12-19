/**
 * Authentication Routes
 * Routes for customer authentication
 */

import { Router } from 'express';
import { AuthController } from '../controllers/auth.controller';
import { validate } from '../middleware/validate.middleware';
import { requireCustomerAuth } from '../middleware/auth.middleware';
import config from '../config/env';
import {
  customerLoginSchema,
  customerSignupSchema,
  requestOtpSchema,
  verifyOtpSchema,
  refreshTokenSchema,
  logoutSchema,
} from '../validators/auth.validator';
import { googleCallbackSchema } from '../validators/commerce.validator';
import { otpRateLimiter, authGeneralRateLimiter } from '../config/rate-limits';

const router = Router();
const authController = new AuthController();

// Password and OAuth authentication are independent of legacy OTP.
router.post(
  '/customer/signup',
  authGeneralRateLimiter.middleware(),
  validate(customerSignupSchema),
  authController.signup,
);
router.post(
  '/customer/login',
  authGeneralRateLimiter.middleware(),
  validate(customerLoginSchema),
  authController.login,
);

// Customer authentication routes
router.use(['/customer/request-otp', '/customer/verify-otp'], (_req, res, next) => {
  if (config.otpProvider !== 'disabled') return next();
  res.status(410).json({
    success: false,
    message: 'Legacy OTP authentication is disabled',
    error: { code: 'OTP_DISABLED' },
  });
});
router.post(
  '/customer/request-otp',
  otpRateLimiter.middleware(),
  validate(requestOtpSchema),
  authController.requestOtp,
);

router.post(
  '/customer/verify-otp',
  otpRateLimiter.middleware(),
  validate(verifyOtpSchema),
  authController.verifyOtp,
);

router.post(
  '/customer/refresh',
  authGeneralRateLimiter.middleware(),
  validate(refreshTokenSchema),
  authController.refreshToken,
);

// Google OAuth (customer only)
// Preserve the popup's opener through redirects and every callback outcome.
// Keep Helmet's isolation policy on all other authentication routes.
router.use(['/customer/google', '/customer/google/callback'], (_req, res, next) => {
  res.set({ 'Cross-Origin-Opener-Policy': 'unsafe-none', 'Cache-Control': 'no-store' });
  next();
});
router.get('/customer/google', authGeneralRateLimiter.middleware(), authController.googleStart);
router.get(
  '/customer/google/callback',
  authGeneralRateLimiter.middleware(),
  validate(googleCallbackSchema),
  authController.googleCallback,
);

router.post('/customer/logout', validate(logoutSchema), authController.logout);

router.post('/customer/logout-all', requireCustomerAuth, authController.logoutAll);

router.get('/customer/me', requireCustomerAuth, authController.getMe);

export default router;
