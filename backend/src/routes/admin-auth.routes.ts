/**
 * Admin Authentication Routes
 * Routes for admin authentication
 */

import { Router } from 'express';
import { AdminAuthController } from '../controllers/admin-auth.controller';
import { validate } from '../middleware/validate.middleware';
import { requireAdminAuth } from '../middleware/admin-auth.middleware';
import {
  adminLoginSchema,
  adminRefreshTokenSchema,
  adminLogoutSchema,
} from '../validators/admin-auth.validator';
import { adminLoginRateLimiter, authGeneralRateLimiter } from '../config/rate-limits';

const router = Router();
const adminAuthController = new AdminAuthController();

// Admin authentication routes
router.post(
  '/admin/login',
  adminLoginRateLimiter.middleware(),
  validate(adminLoginSchema),
  adminAuthController.login,
);

router.post(
  '/admin/refresh',
  authGeneralRateLimiter.middleware(),
  validate(adminRefreshTokenSchema),
  adminAuthController.refreshToken,
);

router.post('/admin/logout', validate(adminLogoutSchema), adminAuthController.logout);

router.post('/admin/logout-all', requireAdminAuth, adminAuthController.logoutAll);

router.get('/admin/me', requireAdminAuth, adminAuthController.getMe);

export default router;
