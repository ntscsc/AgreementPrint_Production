/**
 * Admin dashboard metrics (Objective 21) using aggregate queries only.
 */

import { CommissionStatus, OrderStatus, PaymentStatus, Prisma } from '@prisma/client';
import prisma from '../config/database';

const zero = new Prisma.Decimal(0);

export class AdminDashboardService {
  async metrics() {
    const [
      customersTotal,
      customersActive,
      ordersByStatus,
      brokersTotal,
      brokersActive,
      referredOrders,
      commissionsByStatus,
      paymentsByStatus,
      agreementsByStatus,
    ] = await Promise.all([
      prisma.customer.count(),
      prisma.customer.count({ where: { isActive: true } }),
      prisma.order.groupBy({ by: ['status'], _count: { _all: true }, orderBy: { status: 'asc' } }),
      prisma.broker.count(),
      prisma.broker.count({ where: { isActive: true } }),
      prisma.order.count({
        where: { brokerId: { not: null }, status: { notIn: ['PENDING_PAYMENT', 'CANCELLED'] } },
      }),
      prisma.commission.groupBy({
        by: ['status'],
        _count: { _all: true },
        _sum: { commissionAmount: true },
        orderBy: { status: 'asc' },
      }),
      prisma.payment.groupBy({
        by: ['status'],
        _count: { _all: true },
        _sum: { amount: true },
        orderBy: { status: 'asc' },
      }),
      prisma.agreement.groupBy({
        by: ['status'],
        _count: { _all: true },
        orderBy: { status: 'asc' },
      }),
    ]);

    const orderCounts = Object.fromEntries(Object.values(OrderStatus).map((s) => [s, 0])) as Record<
      OrderStatus,
      number
    >;
    for (const row of ordersByStatus) {
      const count = row._count;
      orderCounts[row.status] = typeof count === 'object' && count ? (count._all ?? 0) : 0;
    }

    const commissions = Object.fromEntries(
      Object.values(CommissionStatus).map((s) => [s, { count: 0, amount: zero.toFixed(2) }]),
    ) as Record<CommissionStatus, { count: number; amount: string }>;
    for (const row of commissionsByStatus) {
      const count = row._count;
      commissions[row.status] = {
        count: typeof count === 'object' && count ? (count._all ?? 0) : 0,
        amount: (row._sum?.commissionAmount ?? zero).toFixed(2),
      };
    }

    const payments = Object.fromEntries(
      Object.values(PaymentStatus).map((s) => [s, { count: 0, amount: zero.toFixed(2) }]),
    ) as Record<PaymentStatus, { count: number; amount: string }>;
    for (const row of paymentsByStatus) {
      const count = row._count;
      payments[row.status] = {
        count: typeof count === 'object' && count ? (count._all ?? 0) : 0,
        amount: (row._sum?.amount ?? zero).toFixed(2),
      };
    }

    const agreements: Record<string, number> = {};
    for (const row of agreementsByStatus) {
      const count = row._count;
      agreements[row.status] = typeof count === 'object' && count ? (count._all ?? 0) : 0;
    }

    const ordersTotal = Object.values(orderCounts).reduce((a, b) => a + b, 0);

    return {
      customers: {
        total: customersTotal,
        active: customersActive,
        inactive: customersTotal - customersActive,
      },
      orders: {
        total: ordersTotal,
        pendingPayment: orderCounts.PENDING_PAYMENT,
        // Paid orders waiting to be picked up plus those being processed
        pendingProcessing: orderCounts.PAYMENT_CONFIRMED + orderCounts.PROCESSING,
        paymentConfirmed: orderCounts.PAYMENT_CONFIRMED,
        processing: orderCounts.PROCESSING,
        printed: orderCounts.PRINTED,
        dispatched: orderCounts.DISPATCHED,
        delivered: orderCounts.DELIVERED,
        cancelled: orderCounts.CANCELLED,
      },
      agreements,
      brokers: { total: brokersTotal, active: brokersActive },
      referrals: { paidReferredOrders: referredOrders },
      commissions,
      payments: { ...payments, revenue: payments.COMPLETED.amount },
      generatedAt: new Date(),
    };
  }
}

export const adminDashboardService = new AdminDashboardService();
