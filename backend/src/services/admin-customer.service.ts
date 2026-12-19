/**
 * Admin customer management (Objective 23). Never exposes OTPs, tokens or secrets.
 */

import { Prisma } from '@prisma/client';
import prisma from '../config/database';
import { NotFoundError } from '../utils/AppError';
import { activityLog } from './activity-log.service';

export const adminCustomerSelect = {
  id: true,
  fullName: true,
  mobile: true,
  email: true,
  isActive: true,
  mobileVerified: true,
  isEmailVerified: true,
  createdAt: true,
  updatedAt: true,
} satisfies Prisma.CustomerSelect;

export class AdminCustomerService {
  async list(filter: { search?: string; isActive?: boolean; skip: number; take: number }) {
    const where: Prisma.CustomerWhereInput = {
      ...(filter.isActive !== undefined ? { isActive: filter.isActive } : {}),
      ...(filter.search
        ? {
            OR: [
              { fullName: { contains: filter.search, mode: 'insensitive' } },
              { email: { contains: filter.search, mode: 'insensitive' } },
              { mobile: { contains: filter.search } },
            ],
          }
        : {}),
    };
    const [items, total] = await prisma.$transaction([
      prisma.customer.findMany({
        where,
        select: { ...adminCustomerSelect, _count: { select: { agreements: true, orders: true } } },
        orderBy: { createdAt: 'desc' },
        skip: filter.skip,
        take: filter.take,
      }),
      prisma.customer.count({ where }),
    ]);
    return { items, total };
  }

  async get(id: string) {
    const customer = await prisma.customer.findUnique({
      where: { id },
      select: {
        ...adminCustomerSelect,
        _count: { select: { agreements: true, orders: true } },
        orders: {
          select: { id: true, orderNumber: true, status: true, totalAmount: true, createdAt: true },
          orderBy: { createdAt: 'desc' },
          take: 20,
        },
      },
    });
    if (!customer) throw new NotFoundError('Customer not found');
    return customer;
  }

  async setActive(id: string, isActive: boolean, adminId: string, ipAddress?: string) {
    const customer = await prisma.customer.findUnique({ where: { id } });
    if (!customer) throw new NotFoundError('Customer not found');
    await prisma.$transaction(async (tx) => {
      await tx.customer.update({ where: { id }, data: { isActive } });
      if (!isActive) {
        await tx.refreshToken.updateMany({
          where: { customerId: id, revokedAt: null },
          data: { revokedAt: new Date() },
        });
      }
      await activityLog.record(
        {
          actorType: 'ADMIN',
          actorId: adminId,
          action: isActive ? 'CUSTOMER_ACTIVATED' : 'CUSTOMER_DEACTIVATED',
          entityType: 'CUSTOMER',
          entityId: id,
          ipAddress,
        },
        tx,
      );
    });
    return this.get(id);
  }
}

export const adminCustomerService = new AdminCustomerService();
