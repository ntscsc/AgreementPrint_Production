import crypto from 'crypto';
import { Prisma } from '@prisma/client';
import prisma from '../config/database';
import config from '../config/env';
import { AppError, NotFoundError } from '../utils/AppError';
import { activityLog } from './activity-log.service';
import { COMMISSION_TRANSITIONS } from './commission.service';

type Tx = Prisma.TransactionClient;
export function commissionPeriod(month: string) {
  const [year, number] = month.split('-').map(Number);
  if (!/^20\d{2}-(0[1-9]|1[0-2])$/.test(month))
    throw new AppError('Invalid commission month', 400, 'INVALID_MONTH');
  return {
    start: new Date(Date.UTC(year, number - 1, 1) - 330 * 60000),
    end: new Date(Date.UTC(year, number, 1) - 330 * 60000),
  };
}
const eligible = (month: string, brokerId?: string): Prisma.CommissionWhereInput => {
  const { start, end } = commissionPeriod(month);
  return {
    ...(brokerId ? { brokerId } : {}),
    status: { not: 'CANCELLED' },
    order: {
      brokerId: brokerId || { not: null },
      agreement: { status: { not: 'DRAFT' } },
      paidAt: { gte: start, lt: end },
      payments: {
        some: { status: 'COMPLETED', signatureVerified: true, verifiedAt: { not: null } },
      },
    },
  };
};
const detailInclude = {
  order: {
    select: {
      id: true,
      orderNumber: true,
      paidAt: true,
      totalAmount: true,
      customer: { select: { fullName: true } },
      agreement: { select: { agreementType: { select: { name: true, code: true } } } },
    },
  },
} satisfies Prisma.CommissionInclude;
type RecordRow = Prisma.CommissionGetPayload<{ include: typeof detailInclude }>;
const statusFor = (total: Prisma.Decimal, paid: Prisma.Decimal) =>
  total.lte(0)
    ? 'NO_COMMISSION'
    : paid.lte(0)
      ? 'UNPAID'
      : paid.gte(total)
        ? 'PAID'
        : 'PARTIALLY_PAID';
const tokenFor = (brokerId: string, month: string, rows: RecordRow[]) =>
  crypto
    .createHmac('sha256', config.jwtSecret)
    .update(
      JSON.stringify([
        brokerId,
        month,
        rows.map((r) => [
          r.id,
          r.status,
          r.commissionAmount.toFixed(2),
          r.commissionRate.toFixed(2),
          r.updatedAt.toISOString(),
          r.order.paidAt?.toISOString(),
        ]),
      ]),
    )
    .digest('hex');
const eventId = (brokerId: string, month: string, token: string) => {
  const hash = crypto
    .createHash('sha256')
    .update(`monthly-settlement:${brokerId}:${month}:${token}`)
    .digest('hex');
  return `${hash.slice(0, 8)}-${hash.slice(8, 12)}-4${hash.slice(13, 16)}-8${hash.slice(17, 20)}-${hash.slice(20, 32)}`;
};

export class MonthlyCommissionService {
  async list(
    month: string,
    filter: { search?: string; status?: string; skip: number; take: number },
  ) {
    const groups = await prisma.commission.groupBy({
      by: ['brokerId', 'status'],
      where: eligible(month),
      _sum: { commissionAmount: true },
      _count: { _all: true },
    });
    const brokers = await prisma.broker.findMany({
      where: { id: { in: [...new Set(groups.map((g) => g.brokerId))] } },
      select: { id: true, name: true, agentCode: true, isActive: true },
    });
    const byBroker = new Map<string, typeof groups>();
    for (const group of groups)
      byBroker.set(group.brokerId, [...(byBroker.get(group.brokerId) || []), group]);
    const mapped = brokers.map((broker) => {
      let total = new Prisma.Decimal(0),
        paid = new Prisma.Decimal(0),
        referredOrders = 0;
      for (const group of byBroker.get(broker.id) || []) {
        const amount = group._sum.commissionAmount || new Prisma.Decimal(0);
        total = total.plus(amount);
        referredOrders += group._count._all;
        if (group.status === 'PAID') paid = paid.plus(amount);
      }
      return {
        broker,
        brokerId: broker.id,
        referredOrders,
        totalCommission: total.toFixed(2),
        paidCommission: paid.toFixed(2),
        pendingCommission: total.minus(paid).toFixed(2),
        payoutStatus: statusFor(total, paid),
      };
    });
    const summary = mapped.reduce(
      (value, row) => ({
        referredOrders: value.referredOrders + row.referredOrders,
        total: value.total.plus(row.totalCommission),
        paid: value.paid.plus(row.paidCommission),
        pending: value.pending.plus(row.pendingCommission),
      }),
      {
        referredOrders: 0,
        total: new Prisma.Decimal(0),
        paid: new Prisma.Decimal(0),
        pending: new Prisma.Decimal(0),
      },
    );
    const search = filter.search?.trim().toLowerCase();
    const filtered = mapped
      .filter(
        (r) =>
          (!search ||
            r.broker.name.toLowerCase().includes(search) ||
            r.broker.agentCode.toLowerCase().includes(search)) &&
          (!filter.status || r.payoutStatus === filter.status),
      )
      .sort(
        (a, b) =>
          a.broker.name.localeCompare(b.broker.name, 'en') ||
          a.broker.id.localeCompare(b.broker.id),
      );
    return {
      month,
      timezone: 'Asia/Kolkata',
      summary: {
        referredOrders: summary.referredOrders,
        totalCommission: summary.total.toFixed(2),
        paidCommission: summary.paid.toFixed(2),
        pendingCommission: summary.pending.toFixed(2),
      },
      items: filtered.slice(filter.skip, filter.skip + filter.take),
      total: filtered.length,
    };
  }
  private async records(tx: Tx, brokerId: string, month: string) {
    return tx.commission.findMany({
      where: eligible(month, brokerId),
      include: detailInclude,
      orderBy: { id: 'asc' },
    });
  }
  async detail(brokerId: string, month: string) {
    return prisma.$transaction(
      async (tx) => {
        const broker = await tx.broker.findUnique({
          where: { id: brokerId },
          select: { id: true, name: true, agentCode: true, isActive: true },
        });
        if (!broker) throw new NotFoundError('Broker not found');
        const records = await this.records(tx, brokerId, month);
        const total = records.reduce(
          (sum, r) => sum.plus(r.commissionAmount),
          new Prisma.Decimal(0),
        );
        const paid = records
          .filter((r) => r.status === 'PAID')
          .reduce((sum, r) => sum.plus(r.commissionAmount), new Prisma.Decimal(0));
        const outstanding = records.filter(
          (r) => COMMISSION_TRANSITIONS[r.status].includes('PAID') && r.commissionAmount.gt(0),
        );
        const history = await tx.activityLog.findMany({
          where: { action: 'MONTHLY_COMMISSION_SETTLED', entityType: 'BROKER', entityId: brokerId },
          orderBy: { createdAt: 'desc' },
        });
        return {
          broker,
          month,
          timezone: 'Asia/Kolkata',
          referredOrders: records.length,
          totalCommission: total.toFixed(2),
          paidCommission: paid.toFixed(2),
          pendingCommission: total.minus(paid).toFixed(2),
          payoutStatus: statusFor(total, paid),
          outstandingRecords: outstanding.length,
          reviewToken: outstanding.length ? tokenFor(brokerId, month, records) : null,
          records,
          settlements: history.filter(
            (h) => (h.metadata as { month?: string } | null)?.month === month,
          ),
        };
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
    );
  }
  async settle(
    brokerId: string,
    month: string,
    reviewToken: string,
    adminId: string,
    options: { paymentReference?: string; ipAddress?: string } = {},
  ) {
    const id = eventId(brokerId, month, reviewToken);
    return prisma.$transaction(
      async (tx) => {
        // Serialize this broker's settlements; new commission FK inserts wait until this commit.
        await tx.$queryRaw`SELECT id FROM brokers WHERE id = ${brokerId} FOR UPDATE`;
        if (!(await tx.broker.findUnique({ where: { id: brokerId }, select: { id: true } })))
          throw new NotFoundError('Broker not found');
        const existing = await tx.activityLog.findUnique({ where: { id } });
        if (existing) return { settlement: existing, alreadyRecorded: true };
        const { start, end } = commissionPeriod(month);
        // Lock orders before commissions, matching cancellation's lock order.
        await tx.$queryRaw`SELECT o.id FROM orders o JOIN commissions c ON c."orderId" = o.id WHERE c."brokerId" = ${brokerId} AND o."paidAt" >= ${start} AND o."paidAt" < ${end} ORDER BY o.id FOR UPDATE OF o`;
        await tx.$queryRaw`SELECT c.id FROM commissions c JOIN orders o ON o.id = c."orderId" WHERE c."brokerId" = ${brokerId} AND o."paidAt" >= ${start} AND o."paidAt" < ${end} ORDER BY c.id FOR UPDATE OF c`;
        const records = await this.records(tx, brokerId, month);
        if (tokenFor(brokerId, month, records) !== reviewToken)
          throw new AppError(
            'Commission records changed. Review the updated settlement before confirming.',
            409,
            'STALE_SETTLEMENT',
          );
        const outstanding = records.filter(
          (r) => COMMISSION_TRANSITIONS[r.status].includes('PAID') && r.commissionAmount.gt(0),
        );
        if (!outstanding.length)
          throw new AppError('No outstanding commission to settle', 409, 'NO_PAYABLE_COMMISSION');
        const amount = outstanding.reduce(
          (sum, r) => sum.plus(r.commissionAmount),
          new Prisma.Decimal(0),
        );
        const now = new Date();
        const updated = await tx.commission.updateMany({
          where: {
            id: { in: outstanding.map((r) => r.id) },
            status: { in: ['PENDING', 'APPROVED'] },
          },
          data: {
            status: 'PAID',
            paidAt: now,
            ...(options.paymentReference ? { paymentReference: options.paymentReference } : {}),
          },
        });
        if (updated.count !== outstanding.length)
          throw new AppError('Commission records changed. Review again.', 409, 'STALE_SETTLEMENT');
        for (const record of outstanding)
          await activityLog.record(
            {
              actorType: 'ADMIN',
              actorId: adminId,
              action: 'COMMISSION_STATUS_CHANGED',
              entityType: 'COMMISSION',
              entityId: record.id,
              metadata: {
                from: record.status,
                to: 'PAID',
                settlementId: id,
                paymentReference: options.paymentReference || null,
              },
              ipAddress: options.ipAddress,
            },
            tx,
          );
        const settlement = await tx.activityLog.create({
          data: {
            id,
            actorType: 'ADMIN',
            actorId: adminId,
            action: 'MONTHLY_COMMISSION_SETTLED',
            entityType: 'BROKER',
            entityId: brokerId,
            createdAt: now,
            ipAddress: options.ipAddress,
            metadata: {
              month,
              timezone: 'Asia/Kolkata',
              amount: amount.toFixed(2),
              commissionIds: outstanding.map((r) => r.id),
              recordCount: outstanding.length,
              paymentReference: options.paymentReference || null,
            },
          },
        });
        return { settlement, alreadyRecorded: false };
      },
      { timeout: 15000 },
    );
  }
}
export const monthlyCommissionService = new MonthlyCommissionService();
