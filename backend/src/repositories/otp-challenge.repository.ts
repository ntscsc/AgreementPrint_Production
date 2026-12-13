/**
 * OTP Challenge Repository
 * Handles database operations for OTP challenges
 */

import { PrismaClient, OtpChallenge } from '@prisma/client';
import prisma from '../config/database';

export class OtpChallengeRepository {
  private prisma: PrismaClient;

  constructor(prismaClient: PrismaClient = prisma) {
    this.prisma = prismaClient;
  }

  async create(data: {
    customerId: string;
    mobile: string;
    otpHash: string;
    expiresAt: Date;
  }): Promise<OtpChallenge> {
    return this.prisma.otpChallenge.create({
      data,
    });
  }

  async findLatestByMobile(mobile: string): Promise<OtpChallenge | null> {
    return this.prisma.otpChallenge.findFirst({
      where: { mobile },
      orderBy: { createdAt: 'desc' },
    });
  }

  async findLatestByCustomerId(customerId: string): Promise<OtpChallenge | null> {
    return this.prisma.otpChallenge.findFirst({
      where: { customerId },
      orderBy: { createdAt: 'desc' },
    });
  }

  async incrementAttempts(id: string): Promise<OtpChallenge> {
    return this.prisma.otpChallenge.update({
      where: { id },
      data: {
        attempts: { increment: 1 },
      },
    });
  }

  async markAsVerified(id: string): Promise<OtpChallenge> {
    return this.prisma.otpChallenge.update({
      where: { id },
      data: {
        verifiedAt: new Date(),
      },
    });
  }

  async deleteExpired(): Promise<number> {
    const result = await this.prisma.otpChallenge.deleteMany({
      where: {
        expiresAt: { lt: new Date() },
      },
    });
    return result.count;
  }

  async findById(id: string): Promise<OtpChallenge | null> {
    return this.prisma.otpChallenge.findUnique({
      where: { id },
    });
  }
}
