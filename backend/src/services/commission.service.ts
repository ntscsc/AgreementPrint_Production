/**
 * Broker commissions (Objective 17).
 * Commissions are created automatically (once) when a referred order's payment is captured:
 *   commissionAmount = order total x broker.commissionRate / 100
 * The rate is configured per broker by admins (default 0 - no rate is assumed).
 * Statuses: PENDING ("To Commission") -> APPROVED -> PAID, or CANCELLED. Admin-only.
 */

import { CommissionStatus, Prisma } from '@prisma/client';
import prisma from '../config/database';
import { AppError, NotFoundError } from '../utils/AppError';
import { activityLog } from './activity-log.service';

export const COMMISSION_TRANSITIONS: Record<CommissionStatus, CommissionStatus[]> = {
  PENDING: ['APPROVED', 'PAID', 'CANCELLED'],
  APPROVED: ['PAID', 'CANCELLED'],
  PAID: [],
  CANCELLED: [],
};

export const COMMISSION_STATUS_LABELS: Record<CommissionStatus, string> = {
  PENDING: 'To Commission',
  APPROVED: 'Approved',
  PAID: 'Paid',
  CANCELLED: 'Cancelled',
};

const commissionInclude = {
  broker: { select: { id: true, name: true, agentCode: true } },
  order: {
    select: {
      id: true,
      orderNumber: true,
      status: true,
      totalAmount: true,
      paidAt: true,
      customer: { select: { id: true, fullName: true } },
    },
  },
} satisfies Prisma.CommissionInclude;

const withLabel = <T extends { status: CommissionStatus }>(c: T) => ({
  ...c,
  statusLabel: COMMISSION_STATUS_LABELS[c.status],
});

export class CommissionService {
  async list(filter: { status?: CommissionStatus; brokerId?: string; skip: number; take: number }) {
    const where: Prisma.CommissionWhereInput = { status: filter.status, brokerId: filter.brokerId };
    const [items, total, sums] = await prisma.$transaction([
      prisma.commission.findMany({
        where,
        include: commissionInclude,
        orderBy: { createdAt: 'desc' },
        skip: filter.skip,
        take: filter.take,
      }),
      prisma.commission.count({ where }),
      prisma.commission.aggregate({ where, _sum: { commissionAmount: true } }),
    ]);
    return {
      items: items.map(withLabel),
      total,
      totalCommissionAmount: sums._sum.commissionAmount ?? new Prisma.Decimal(0),
    };
  }

  async get(id: string) {
    const c = await prisma.commission.findUnique({ where: { id }, include: commissionInclude });
    if (!c) throw new NotFoundError('Commission not found');
    return withLabel(c);
  }

  async updateStatus(
    id: string,
    toStatus: CommissionStatus,
    adminId: string,
    options: { paymentReference?: string; notes?: string; ipAddress?: string },
  ) {
    const current = await prisma.commission.findUnique({ where: { id } });
    if (!current) throw new NotFoundError('Commission not found');
    if (current.status === toStatus) return this.get(id);
    if (!COMMISSION_TRANSITIONS[current.status].includes(toStatus)) {
      throw new AppError(
        `Invalid commission status transition from ${current.status} to ${toStatus}`,
        400,
        'INVALID_STATUS_TRANSITION',
      );
    }
    const now = new Date();
    await prisma.$transaction(async (tx) => {
      const res = await tx.commission.updateMany({
        where: { id, status: current.status },
        data: {
          status: toStatus,
          ...(toStatus === 'APPROVED' ? { approvedAt: now } : {}),
          ...(toStatus === 'PAID'
            ? { paidAt: now, paymentReference: options.paymentReference }
            : {}),
          ...(toStatus === 'CANCELLED' ? { cancelledAt: now } : {}),
          ...(options.notes !== undefined ? { notes: options.notes } : {}),
        },
      });
      if (res.count !== 1) {
        throw new AppError('Commission changed concurrently. Please retry', 409, 'STATUS_CONFLICT');
      }
      await activityLog.record(
        {
          actorType: 'ADMIN',
          actorId: adminId,
          action: 'COMMISSION_STATUS_CHANGED',
          entityType: 'COMMISSION',
          entityId: id,
          metadata: {
            from: current.status,
            to: toStatus,
            paymentReference: options.paymentReference ?? null,
          },
          ipAddress: options.ipAddress,
        },
        tx,
      );
    });
    return this.get(id);
  }
}

export const commissionService = new CommissionService();
