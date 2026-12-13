/**
 * Admin Refresh Token Repository
 * Handles database operations for admin refresh tokens
 */

import { PrismaClient, AdminRefreshToken } from '@prisma/client';
import prisma from '../config/database';

export class AdminRefreshTokenRepository {
  private prisma: PrismaClient;

  constructor(prismaClient: PrismaClient = prisma) {
    this.prisma = prismaClient;
  }

  async create(data: {
    tokenHash: string;
    adminId: string;
    expiresAt: Date;
    ipAddress?: string;
    userAgent?: string;
  }): Promise<AdminRefreshToken> {
    return this.prisma.adminRefreshToken.create({
      data,
    });
  }

  async findByTokenHash(tokenHash: string): Promise<AdminRefreshToken | null> {
    return this.prisma.adminRefreshToken.findUnique({
      where: { tokenHash },
      include: { admin: true },
    });
  }

  async findActiveByAdminId(adminId: string): Promise<AdminRefreshToken[]> {
    return this.prisma.adminRefreshToken.findMany({
      where: {
        adminId,
        expiresAt: { gt: new Date() },
        revokedAt: null,
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  async revoke(tokenHash: string): Promise<AdminRefreshToken> {
    return this.prisma.adminRefreshToken.update({
      where: { tokenHash },
      data: { revokedAt: new Date() },
    });
  }

  async revokeAllForAdmin(adminId: string): Promise<number> {
    const result = await this.prisma.adminRefreshToken.updateMany({
      where: {
        adminId,
        revokedAt: null,
      },
      data: { revokedAt: new Date() },
    });
    return result.count;
  }

  async deleteExpired(): Promise<number> {
    const result = await this.prisma.adminRefreshToken.deleteMany({
      where: {
        expiresAt: { lt: new Date() },
      },
    });
    return result.count;
  }

  async findById(id: string): Promise<AdminRefreshToken | null> {
    return this.prisma.adminRefreshToken.findUnique({
      where: { id },
    });
  }
}
