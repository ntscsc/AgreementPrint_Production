/**
 * Admin Authentication Middleware
 * Verifies JWT access token and attaches admin to request
 */

import { Request, Response, NextFunction } from 'express';
import { AdminAuthService } from '../services/admin-auth.service';
import { AppError } from '../utils/app-error';

/**
 * Admin authentication middleware
 * Verifies JWT access token and attaches admin to request
 * CRITICAL: Customer tokens are rejected by role validation in AdminAuthService
 */
export const requireAdminAuth = async (
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  res.setHeader('Cache-Control', 'private, no-store');
  try {
    const authHeader = req.headers.authorization;

    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      throw new AppError('ADMIN_UNAUTHORIZED', 'No authentication token provided', 401);
    }

    const token = authHeader.substring(7); // Remove 'Bearer ' prefix

    const adminAuthService = new AdminAuthService();
    const admin = await adminAuthService.verifyAccessToken(token);

    // Attach admin to request
    req.admin = admin;

    next();
  } catch (error) {
    next(error);
  }
};

/**
 * Admin resource guard for /admin/* management APIs.
 * - No/invalid/expired token: 401 (unauthenticated)
 * - Valid token that belongs to a non-admin principal (e.g. a customer): 403 ADMIN_FORBIDDEN
 */
export const requireAdminAccess = async (
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  await requireAdminAuth(req, res, (error?: unknown) => {
    if (
      error instanceof AppError &&
      error.code === 'ADMIN_UNAUTHORIZED' &&
      req.headers.authorization?.startsWith('Bearer ')
    ) {
      next(new AppError('ADMIN_FORBIDDEN', 'Admin access required', 403));
      return;
    }
    next(error);
  });
};

/**
 * Optional admin authentication middleware
 * Attaches admin if token is present but doesn't fail if missing
 */
export const optionalAdminAuth = async (
  req: Request,
  _res: Response,
  next: NextFunction,
): Promise<void> => {
  try {
    const authHeader = req.headers.authorization;

    if (authHeader && authHeader.startsWith('Bearer ')) {
      const token = authHeader.substring(7);
      const adminAuthService = new AdminAuthService();
      const admin = await adminAuthService.verifyAccessToken(token);
      req.admin = admin;
    }

    next();
  } catch {
    // Invalid or expired token - continue without admin
    next();
  }
};
