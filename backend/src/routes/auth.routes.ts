/**
 * Authentication Routes
 * Routes for customer authentication
 */

import { Router } from 'express';
import { AuthController } from '../controllers/auth.controller';
import { validate } from '../middleware/validate.middleware';
import { requireCustomerAuth } from '../middleware/auth.middleware';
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

// Legacy OTP endpoints remain for existing mobile verification clients.
router.post(
  '/customer/signup',
  authGeneralRateLimiter.middleware(),
  validate(customerSignupSchema),
  authController.signup
);
router.post(
  '/customer/login',
  authGeneralRateLimiter.middleware(),
  validate(customerLoginSchema),
  authController.login
);

// Customer authentication routes
router.post(
  '/customer/request-otp',
  otpRateLimiter.middleware(),
  validate(requestOtpSchema),
  authController.requestOtp
);

router.post(
  '/customer/verify-otp',
  otpRateLimiter.middleware(),
  validate(verifyOtpSchema),
  authController.verifyOtp
);

router.post(
  '/customer/refresh',
  authGeneralRateLimiter.middleware(),
  validate(refreshTokenSchema),
  authController.refreshToken
);

// Google OAuth (customer only)
router.get('/customer/google', authGeneralRateLimiter.middleware(), authController.googleStart);
router.get(
  '/customer/google/callback',
  authGeneralRateLimiter.middleware(),
  validate(googleCallbackSchema),
  authController.googleCallback
);

router.post('/customer/logout', validate(logoutSchema), authController.logout);

router.post('/customer/logout-all', requireCustomerAuth, authController.logoutAll);

router.get('/customer/me', requireCustomerAuth, authController.getMe);

export default router;
