/**
 * Broker / agent management (Objectives 16 & 23). Brokers are NOT login users.
 */

import { Prisma } from '@prisma/client';
import prisma from '../config/database';
import { AppError, NotFoundError } from '../utils/AppError';
import { normalizeMobileNumber } from '../utils/mobile.util';
import { normalizeEmail } from '../utils/email.util';
import { activityLog } from './activity-log.service';

export interface BrokerInput {
  name?: string;
  mobile?: string;
  email?: string | null;
  agentCode?: string;
  commissionRate?: number;
  isActive?: boolean;
}

const toMobile = (mobile: string): string => {
  try {
    return normalizeMobileNumber(mobile);
  } catch {
    throw new AppError('Invalid mobile number', 400, 'INVALID_MOBILE_NUMBER');
  }
};

export class BrokerService {
  async create(
    input: Required<Pick<BrokerInput, 'name' | 'mobile' | 'agentCode'>> & BrokerInput,
    adminId: string,
  ) {
    const agentCode = input.agentCode.trim();
    const exists = await prisma.broker.findFirst({ where: { agentCode: { equals: agentCode, mode: 'insensitive' } } });
    if (exists) throw new AppError('Agent code already exists', 409, 'AGENT_CODE_EXISTS');
    const broker = await prisma.broker.create({
      data: {
        name: input.name.trim(),
        mobile: toMobile(input.mobile),
        email: input.email ? normalizeEmail(input.email) : null,
        agentCode,
        commissionRate: new Prisma.Decimal(input.commissionRate ?? 0),
        isActive: input.isActive ?? true,
      },
    });
    await activityLog.record({
      actorType: 'ADMIN',
      actorId: adminId,
      action: 'BROKER_CREATED',
      entityType: 'BROKER',
      entityId: broker.id,
      metadata: { agentCode },
    });
    return broker;
  }

  async update(id: string, input: BrokerInput, adminId: string) {
    const broker = await prisma.broker.findUnique({ where: { id } });
    if (!broker) throw new NotFoundError('Broker not found');

    const data: Prisma.BrokerUpdateInput = {};
    if (input.name !== undefined) data.name = input.name.trim();
    if (input.mobile !== undefined) data.mobile = toMobile(input.mobile);
    if (input.email !== undefined) data.email = input.email ? normalizeEmail(input.email) : null;
    if (input.commissionRate !== undefined)
      data.commissionRate = new Prisma.Decimal(input.commissionRate);
    if (input.isActive !== undefined) data.isActive = input.isActive;
    if (input.agentCode !== undefined) {
      const agentCode = input.agentCode.trim();
      if (agentCode !== broker.agentCode) {
        const referred = await prisma.order.count({ where: { brokerId: id } });
        if (referred > 0) {
          throw new AppError(
            'Agent code cannot change after it has been used for orders',
            409,
            'AGENT_CODE_IN_USE',
          );
        }
        const taken = await prisma.broker.findFirst({ where: { agentCode: { equals: agentCode, mode: 'insensitive' } } });
        if (taken) throw new AppError('Agent code already exists', 409, 'AGENT_CODE_EXISTS');
        data.agentCode = agentCode;
      }
    }

    const updated = await prisma.broker.update({ where: { id }, data });
    await activityLog.record({
      actorType: 'ADMIN',
      actorId: adminId,
      action:
        input.isActive === undefined
          ? 'BROKER_UPDATED'
          : input.isActive
            ? 'BROKER_ACTIVATED'
            : 'BROKER_DEACTIVATED',
      entityType: 'BROKER',
      entityId: id,
      metadata: { fields: Object.keys(input) },
    });
    return updated;
  }

  async list(filter: { search?: string; isActive?: boolean; skip: number; take: number }) {
    const where: Prisma.BrokerWhereInput = {
      ...(filter.isActive !== undefined ? { isActive: filter.isActive } : {}),
      ...(filter.search
        ? {
            OR: [
              { name: { contains: filter.search, mode: 'insensitive' } },
              { agentCode: { contains: filter.search, mode: 'insensitive' } },
              { mobile: { contains: filter.search } },
              { email: { contains: filter.search, mode: 'insensitive' } },
            ],
          }
        : {}),
    };
    const [items, total] = await prisma.$transaction([
      prisma.broker.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: filter.skip,
        take: filter.take,
        include: { _count: { select: { orders: true, agreements: true, commissions: true } } },
      }),
      prisma.broker.count({ where }),
    ]);
    return { items, total };
  }

  async get(id: string) {
    const broker = await prisma.broker.findUnique({
      where: { id },
      include: { _count: { select: { orders: true, agreements: true, commissions: true } } },
    });
    if (!broker) throw new NotFoundError('Broker not found');
    const commissionTotals = await prisma.commission.groupBy({
      by: ['status'],
      where: { brokerId: id },
      _sum: { commissionAmount: true },
      _count: { _all: true },
    });
    return { ...broker, commissionTotals };
  }

  async referrals(id: string, skip: number, take: number) {
    await this.get(id);
    const where: Prisma.OrderWhereInput = { brokerId: id };
    const [items, total] = await prisma.$transaction([
      prisma.order.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip,
        take,
        select: {
          id: true,
          orderNumber: true,
          status: true,
          totalAmount: true,
          createdAt: true,
          paidAt: true,
          customer: { select: { id: true, fullName: true } },
          commission: { select: { id: true, commissionAmount: true, status: true } },
        },
      }),
      prisma.order.count({ where }),
    ]);
    return { items, total };
  }
}

export const brokerService = new BrokerService();
