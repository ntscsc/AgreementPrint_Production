/**
 * Admin Authentication Service
 * Handles admin authentication logic (email+password, JWT tokens)
 */

import jwt from 'jsonwebtoken';
import prisma from '../config/database';
import {
  signAccessToken,
  createOpaqueToken,
  hashOpaqueToken,
  refreshTokenExpiry,
} from '../utils/token.util';
import { Admin } from '@prisma/client';
import { AdminRepository } from '../repositories/admin.repository';
import { AdminRefreshTokenRepository } from '../repositories/admin-refresh-token.repository';
import { normalizeEmail, isValidEmail } from '../utils/email.util';
import { verifyPassword } from '../utils/password.util';
import { config } from '../config/env';
import { AppError } from '../utils/app-error';

// bcrypt hash of a random value; used only to keep login timing constant for unknown emails
const DUMMY_PASSWORD_HASH = '$2b$12$mLhVpl6kCX02dQBoP1kxguve/FiQTzFho7lWuCa21lQxip8SdR.3.';

export interface AdminTokenPair {
  accessToken: string;
  refreshToken: string;
}

export interface AdminTokenPayload {
  adminId: string;
  email: string;
  type: 'access' | 'refresh';
  role: 'admin'; // Explicit role to prevent confusion with customer tokens
}

export class AdminAuthService {
  private adminRepo: AdminRepository;
  private refreshTokenRepo: AdminRefreshTokenRepository;

  constructor(adminRepo?: AdminRepository, refreshTokenRepo?: AdminRefreshTokenRepository) {
    this.adminRepo = adminRepo || new AdminRepository();
    this.refreshTokenRepo = refreshTokenRepo || new AdminRefreshTokenRepository();
  }

  /**
   * Admin login with email and password
   */
  async login(
    email: string,
    password: string,
    ipAddress?: string,
    userAgent?: string,
  ): Promise<{ admin: Admin; tokens: AdminTokenPair }> {
    // Normalize and validate email
    const normalizedEmail = normalizeEmail(email);
    if (!isValidEmail(normalizedEmail)) {
      // Generic error to prevent email enumeration
      throw new AppError('ADMIN_AUTHENTICATION_FAILED', 'Invalid credentials', 401);
    }

    // Find admin by email
    const admin = await this.adminRepo.findByEmail(normalizedEmail);
    if (!admin) {
      // Equalise timing with the real password check, then fail generically
      await verifyPassword(password, DUMMY_PASSWORD_HASH);
      throw new AppError('ADMIN_AUTHENTICATION_FAILED', 'Invalid credentials', 401);
    }

    // Verify password before revealing any account state
    const isPasswordValid = await verifyPassword(password, admin.passwordHash);
    if (!isPasswordValid) {
      throw new AppError('ADMIN_AUTHENTICATION_FAILED', 'Invalid credentials', 401);
    }

    if (!admin.isActive) {
      throw new AppError('ADMIN_ACCOUNT_DISABLED', 'Admin account is disabled', 403);
    }

    // Update last login time
    const updatedAdmin = await this.adminRepo.update(admin.id, {
      lastLoginAt: new Date(),
    });

    // Generate tokens
    const tokens = await this.generateTokenPair(updatedAdmin, ipAddress, userAgent);

    return { admin: updatedAdmin, tokens };
  }

  /**
   * Generate access and refresh token pair for admin
   */
  async generateTokenPair(
    admin: Admin,
    ipAddress?: string,
    userAgent?: string,
  ): Promise<AdminTokenPair> {
    const accessToken = signAccessToken({
      adminId: admin.id,
      email: admin.email,
      type: 'access',
      role: 'admin',
    });

    const refresh = createOpaqueToken();
    await this.refreshTokenRepo.create({
      tokenHash: refresh.hash,
      adminId: admin.id,
      expiresAt: refreshTokenExpiry(),
      ipAddress,
      userAgent: userAgent?.slice(0, 500),
    });

    return {
      accessToken,
      refreshToken: refresh.value,
    };
  }

  /**
   * Refresh access token using refresh token
   */
  async refreshAccessToken(
    refreshToken: string,
    ipAddress?: string,
    userAgent?: string,
  ): Promise<AdminTokenPair> {
    // Hash the provided refresh token
    const tokenHash = hashOpaqueToken(refreshToken);

    // Find refresh token in DB
    const storedToken = await this.refreshTokenRepo.findByTokenHash(tokenHash);

    if (!storedToken) {
      throw new AppError('ADMIN_REFRESH_TOKEN_INVALID', 'Invalid refresh token', 401);
    }

    // Check if revoked
    if (storedToken.revokedAt) {
      throw new AppError('ADMIN_SESSION_REVOKED', 'Session has been revoked', 401);
    }

    // Check if expired
    if (storedToken.expiresAt < new Date()) {
      throw new AppError('ADMIN_REFRESH_TOKEN_EXPIRED', 'Refresh token has expired', 401);
    }

    // Get admin
    const admin = await this.adminRepo.findById(storedToken.adminId);
    if (!admin) {
      throw new AppError('ADMIN_NOT_FOUND', 'Admin not found', 404);
    }

    // Check if admin is still active
    if (!admin.isActive) {
      throw new AppError('ADMIN_ACCOUNT_DISABLED', 'Admin account is disabled', 403);
    }

    // Revoke old refresh token atomically (a replayed token cannot mint a second session)
    const revoked = await prisma.adminRefreshToken.updateMany({
      where: { tokenHash, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    if (revoked.count !== 1) {
      throw new AppError('ADMIN_SESSION_REVOKED', 'Session has been revoked', 401);
    }

    return this.generateTokenPair(admin, ipAddress, userAgent);
  }

  /**
   * Logout - revoke refresh token
   */
  async logout(refreshToken: string): Promise<void> {
    const tokenHash = hashOpaqueToken(refreshToken);

    const storedToken = await this.refreshTokenRepo.findByTokenHash(tokenHash);
    if (storedToken && !storedToken.revokedAt) {
      await this.refreshTokenRepo.revoke(tokenHash);
    }
  }

  /**
   * Logout from all devices - revoke all refresh tokens
   */
  async logoutAll(adminId: string): Promise<number> {
    return this.refreshTokenRepo.revokeAllForAdmin(adminId);
  }

  /**
   * Verify access token and return admin
   */
  async verifyAccessToken(token: string): Promise<Admin> {
    try {
      const payload = jwt.verify(token, config.jwtSecret) as AdminTokenPayload;

      // Validate token type
      if (payload.type !== 'access') {
        throw new AppError('ADMIN_TOKEN_INVALID', 'Invalid token type', 401);
      }

      // Validate role - critical security check
      if (payload.role !== 'admin') {
        throw new AppError('ADMIN_UNAUTHORIZED', 'Token is not for admin access', 401);
      }

      const admin = await this.adminRepo.findById(payload.adminId);
      if (!admin) {
        throw new AppError('ADMIN_NOT_FOUND', 'Admin not found', 404);
      }

      // Check if admin is still active
      if (!admin.isActive) {
        throw new AppError('ADMIN_ACCOUNT_DISABLED', 'Admin account is disabled', 403);
      }

      return admin;
    } catch (error) {
      if (error instanceof jwt.TokenExpiredError) {
        throw new AppError('ADMIN_TOKEN_EXPIRED', 'Access token has expired', 401);
      }
      if (error instanceof jwt.JsonWebTokenError) {
        throw new AppError('ADMIN_TOKEN_INVALID', 'Invalid access token', 401);
      }
      throw error;
    }
  }

  /**
   * Get admin by ID
   */
  async getAdminById(adminId: string): Promise<Admin | null> {
    return this.adminRepo.findById(adminId);
  }
}
