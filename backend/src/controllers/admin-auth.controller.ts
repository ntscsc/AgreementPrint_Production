/**
 * Admin Authentication Controller
 * Handles admin authentication HTTP requests
 */

import { Request, Response, NextFunction } from 'express';
import { AdminAuthService } from '../services/admin-auth.service';

export class AdminAuthController {
  private adminAuthService: AdminAuthService;

  constructor(adminAuthService?: AdminAuthService) {
    this.adminAuthService = adminAuthService || new AdminAuthService();
  }

  /**
   * POST /api/v1/auth/admin/login
   * Admin login with email and password
   */
  login = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const { email, password } = req.body;
      const ipAddress = req.ip;
      const userAgent = req.get('user-agent');

      const result = await this.adminAuthService.login(email, password, ipAddress, userAgent);

      res.status(200).json({
        success: true,
        message: 'Admin login successful',
        data: {
          admin: {
            id: result.admin.id,
            email: result.admin.email,
            fullName: result.admin.fullName,
            isActive: result.admin.isActive,
            lastLoginAt: result.admin.lastLoginAt,
            createdAt: result.admin.createdAt,
          },
          accessToken: result.tokens.accessToken,
          refreshToken: result.tokens.refreshToken,
        },
      });
    } catch (error) {
      next(error);
    }
  };

  /**
   * POST /api/v1/auth/admin/refresh
   * Refresh access token
   */
  refreshToken = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const { refreshToken } = req.body;
      const ipAddress = req.ip;
      const userAgent = req.get('user-agent');

      const tokens = await this.adminAuthService.refreshAccessToken(
        refreshToken,
        ipAddress,
        userAgent,
      );

      res.status(200).json({
        success: true,
        message: 'Token refreshed successfully',
        data: tokens,
      });
    } catch (error) {
      next(error);
    }
  };

  /**
   * POST /api/v1/auth/admin/logout
   * Logout from current device
   */
  logout = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const { refreshToken } = req.body;

      await this.adminAuthService.logout(refreshToken);

      res.status(200).json({
        success: true,
        message: 'Logged out successfully',
      });
    } catch (error) {
      next(error);
    }
  };

  /**
   * POST /api/v1/auth/admin/logout-all
   * Logout from all devices
   */
  logoutAll = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      // Get admin from authenticated request
      const adminId = req.admin?.id;
      if (!adminId) {
        res.status(401).json({
          success: false,
          message: 'Unauthorized',
          error: { code: 'ADMIN_UNAUTHORIZED' },
        });
        return;
      }

      const revokedCount = await this.adminAuthService.logoutAll(adminId);

      res.status(200).json({
        success: true,
        message: `Logged out from ${revokedCount} device(s)`,
        data: { revokedCount },
      });
    } catch (error) {
      next(error);
    }
  };

  /**
   * GET /api/v1/auth/admin/me
   * Get current authenticated admin
   */
  getMe = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      // Get admin from authenticated request
      const admin = req.admin;
      if (!admin) {
        res.status(401).json({
          success: false,
          message: 'Unauthorized',
          error: { code: 'ADMIN_UNAUTHORIZED' },
        });
        return;
      }

      res.status(200).json({
        success: true,
        message: 'Admin retrieved successfully',
        data: {
          admin: {
            id: admin.id,
            email: admin.email,
            fullName: admin.fullName,
            isActive: admin.isActive,
            lastLoginAt: admin.lastLoginAt,
            createdAt: admin.createdAt,
            updatedAt: admin.updatedAt,
          },
        },
      });
    } catch (error) {
      next(error);
    }
  };
}
