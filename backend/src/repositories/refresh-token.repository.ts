/**
 * Refresh Token Repository
 * Handles database operations for refresh tokens
 */

import { PrismaClient, RefreshToken } from '@prisma/client';
import prisma from '../config/database';

export class RefreshTokenRepository {
  private prisma: PrismaClient;

  constructor(prismaClient: PrismaClient = prisma) {
    this.prisma = prismaClient;
  }

  async create(data: {
    tokenHash: string;
    customerId: string;
    expiresAt: Date;
    ipAddress?: string;
    userAgent?: string;
  }): Promise<RefreshToken> {
    return this.prisma.refreshToken.create({
      data,
    });
  }

  async findByTokenHash(tokenHash: string): Promise<RefreshToken | null> {
    return this.prisma.refreshToken.findUnique({
      where: { tokenHash },
      include: { customer: true },
    });
  }

  async findActiveByCustomerId(customerId: string): Promise<RefreshToken[]> {
    return this.prisma.refreshToken.findMany({
      where: {
        customerId,
        expiresAt: { gt: new Date() },
        revokedAt: null,
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  async revoke(tokenHash: string): Promise<RefreshToken> {
    return this.prisma.refreshToken.update({
      where: { tokenHash },
      data: { revokedAt: new Date() },
    });
  }

  async revokeAllForCustomer(customerId: string): Promise<number> {
    const result = await this.prisma.refreshToken.updateMany({
      where: {
        customerId,
        revokedAt: null,
      },
      data: { revokedAt: new Date() },
    });
    return result.count;
  }

  async deleteExpired(): Promise<number> {
    const result = await this.prisma.refreshToken.deleteMany({
      where: {
        expiresAt: { lt: new Date() },
      },
    });
    return result.count;
  }

  async findById(id: string): Promise<RefreshToken | null> {
    return this.prisma.refreshToken.findUnique({
      where: { id },
    });
  }
}
