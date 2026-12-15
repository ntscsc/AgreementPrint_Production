import { paidOrderWhere } from './paid-order';
/**
 * Orders (Objective 18) and order status / delivery tracking (Objective 19).
 */

import crypto from 'crypto';
import { ActorType, OrderStatus, Prisma } from '@prisma/client';
import prisma from '../config/database';
import { AppError, ForbiddenError, NotFoundError } from '../utils/AppError';
import { agreementLifecycle, agreementFullInclude } from './agreement-lifecycle.service';
import { storedDeliveryRegion } from './pricing-configuration.service';
import { pricingService } from './pricing.service';
import { activityLog } from './activity-log.service';
import { notificationService } from './notification.service';
import { toPublicDocument } from './document.service';
import {
  deliveryDetailsSchema,
  senderDetailsSchema,
  DeliveryInput,
} from '../validators/delivery.validator';

export type DeliveryDetails = DeliveryInput;

/** Allowed operational transitions (admin). PENDING_PAYMENT -> PAYMENT_CONFIRMED is payment-driven only. */
export const ORDER_TRANSITIONS: Record<OrderStatus, OrderStatus[]> = {
  PENDING_PAYMENT: ['CANCELLED'],
  PAYMENT_CONFIRMED: ['PROCESSING', 'PRINTED', 'DISPATCHED', 'DELIVERED', 'CANCELLED'],
  PROCESSING: ['PRINTED', 'DISPATCHED', 'DELIVERED', 'CANCELLED'],
  PRINTED: ['PROCESSING', 'DISPATCHED', 'DELIVERED', 'CANCELLED'],
  DISPATCHED: ['PROCESSING', 'PRINTED', 'DELIVERED', 'CANCELLED'],
  DELIVERED: ['PROCESSING', 'PRINTED', 'DISPATCHED', 'CANCELLED'],
  CANCELLED: [],
};

const STATUS_TIMESTAMP: Partial<Record<OrderStatus, keyof Prisma.OrderUncheckedUpdateManyInput>> = {
  PAYMENT_CONFIRMED: 'paidAt',
  PROCESSING: 'processingAt',
  PRINTED: 'printedAt',
  DISPATCHED: 'dispatchedAt',
  DELIVERED: 'deliveredAt',
  CANCELLED: 'cancelledAt',
};

const STATUS_MESSAGES: Record<OrderStatus, string> = {
  PENDING_PAYMENT: 'Your order has been created and is awaiting payment.',
  PAYMENT_CONFIRMED: 'Payment received. Your order is confirmed.',
  PROCESSING: 'Your agreement is being processed.',
  PRINTED: 'Your agreement has been printed.',
  DISPATCHED: 'Your agreement has been dispatched.',
  DELIVERED: 'Your agreement has been delivered.',
  CANCELLED: 'Your order has been cancelled.',
};

export const generateOrderNumber = (): string => {
  const d = new Date();
  const ymd = `${d.getUTCFullYear()}${String(d.getUTCMonth() + 1).padStart(2, '0')}${String(d.getUTCDate()).padStart(2, '0')}`;
  return `NTS-${ymd}-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
};

/** Fields safe to show customers (no admin-only or gateway secrets). */
export const customerOrderSelect = {
  id: true,
  orderNumber: true,
  status: true,
  baseAmount: true,
  stampPaperCost: true,
  totalAmount: true,
  pricingSnapshot: true,
  courierCharge: true,
  deliveryRegion: true,
  pricingVersion: true,
  quotationVersion: true,
  currency: true,
  stampPaperValue: true,
  stampPaperLabel: true,
  referralCode: true,
  senderName: true,
  senderMobile: true,
  senderAddress: true,
  senderCity: true,
  senderState: true,
  senderPincode: true,
  recipientName: true,
  recipientMobile: true,
  deliveryAddressSource: true,
  deliveryConfirmedAt: true,
  deliveryAddress: true,
  deliveryCity: true,
  deliveryState: true,
  deliveryPincode: true,
  courierName: true,
  trackingNumber: true,
  trackingUrl: true,
  createdAt: true,
  updatedAt: true,
  paidAt: true,
  processingAt: true,
  printedAt: true,
  dispatchedAt: true,
  deliveredAt: true,
  cancelledAt: true,
  agreement: {
    select: {
      id: true,
      referenceNumber: true,
      status: true,
      agreementType: { select: { code: true, name: true } },
    },
  },
} satisfies Prisma.OrderSelect;

export class OrderService {
  /**
   * Create the order for a completed agreement, or refresh the pricing/delivery snapshot of
   * its existing unpaid order. Retries never create duplicates (one order per agreement).
   */
  async createOrder(
    customerId: string,
    agreementId: string,
    delivery: DeliveryDetails,
    reviewToken?: string
  ): Promise<{
    order: Awaited<ReturnType<OrderService['getCustomerOrder']>>;
    created: boolean;
  }> {
    await agreementLifecycle.loadOwned(agreementId, customerId);
    const result = await prisma.$transaction(
      async (tx) => {
        await tx.$queryRaw`SELECT id FROM agreements WHERE id = ${agreementId} FOR UPDATE`;
        const agreement = await tx.agreement.findUniqueOrThrow({
          where: { id: agreementId },
          include: agreementFullInclude,
        });
        await tx.$queryRaw`SELECT id FROM orders WHERE "agreementId" = ${agreementId} FOR UPDATE`;
        const frozen = await tx.order.findUnique({
          where: { agreementId },
          include: {
            payments: { where: { razorpayOrderId: { not: null } }, select: { id: true } },
          },
        });
        if (frozen?.status === 'PENDING_PAYMENT' && !frozen.paidAt && frozen.payments.length) {
          const parsed = deliveryDetailsSchema.parse(delivery);
          const keys = [
            'recipientName',
            'recipientMobile',
            'deliveryAddress',
            'deliveryCity',
            'deliveryState',
            'deliveryPincode',
            'deliveryRegion',
          ] as const;
          if (
            keys.some((key) =>
              key === 'deliveryRegion'
                ? parsed.deliveryRegion !== storedDeliveryRegion(frozen.deliveryRegion)
                : parsed[key] !== frozen[key]
            )
          )
            throw new AppError(
              'Payment has already locked this delivery address. Resume the saved checkout or contact support.',
              409,
              'PAYMENT_SNAPSHOT_LOCKED'
            );
          if (reviewToken && reviewToken !== `order:${frozen.id}`)
            throw new AppError(
              'Review the saved payment amount before retrying.',
              409,
              'PRICING_CHANGED'
            );
          return { id: frozen.id, created: false };
        }
        const settledOrder = await tx.order.findFirst({
          where: {
            agreementId,
            OR: [{ paidAt: { not: null } }, { payments: { some: { status: 'COMPLETED' } } }],
          },
          select: { id: true },
        });
        if (settledOrder) {
          throw new AppError(
            'This agreement already has a paid order',
            409,
            'ORDER_ALREADY_EXISTS',
            {
              orderId: settledOrder.id,
            }
          );
        }

        if (agreement.status !== 'SUBMITTED') {
          throw new AppError(
            'The agreement must be completed before an order can be placed',
            400,
            'AGREEMENT_NOT_COMPLETED'
          );
        }
        const customized = agreement.agreementType.code === 'CUSTOMIZED_LEGAL';
        if (!customized && !agreement.stampPaperOptionId) {
          throw new AppError(
            'Please select a stamp paper option first',
            400,
            'STAMP_PAPER_REQUIRED'
          );
        }
        if (agreement.broker && !agreement.broker.isActive) {
          throw new AppError(
            'The applied agent code is no longer active. Remove it or apply another code',
            400,
            'INACTIVE_AGENT_CODE'
          );
        }

        if (customized && (await agreementLifecycle.validate(agreement)).length) {
          throw new AppError(
            'A valid uploaded source document is required',
            409,
            'SOURCE_DOCUMENT_MISSING'
          );
        }
        const quote = await pricingService.quote(
          agreement.agreementTypeId,
          customized ? null : agreement.stampPaperOptionId,
          agreementId,
          delivery,
          tx,
          agreement.broker
        );
        if (reviewToken && quote.reviewToken !== reviewToken)
          throw new AppError(
            'Pricing or quotation changed. Review the updated amount before payment.',
            409,
            'PRICING_CHANGED'
          );
        if (quote.raw.total.lte(0)) {
          throw new AppError(
            'Pricing is not configured for this agreement',
            409,
            'PRICING_NOT_CONFIGURED'
          );
        }

        const parsedDelivery = deliveryDetailsSchema.safeParse(delivery);
        if (!parsedDelivery.success) {
          throw new AppError('Complete the delivery details', 400, 'INVALID_DELIVERY_DETAILS', {
            errors: parsedDelivery.error.issues.map((issue) => ({
              field: issue.path.join('.'),
              message: issue.message,
            })),
          });
        }
        const deliverySnapshot = { ...parsedDelivery.data };
        delete deliverySnapshot.deliveryConfirmed;
        const customer = await tx.customer.findUniqueOrThrow({ where: { id: customerId } });
        const previous = await tx.order.findUnique({ where: { agreementId } });
        // Snapshot only the authenticated creator's identity and their explicitly supplied
        // contact address. Legal-party and delivery addresses are never sender defaults.
        const sender = {
          senderName: previous?.senderName || customer.fullName || parsedDelivery.data.senderName,
          senderMobile:
            previous?.senderMobile || customer.mobile || parsedDelivery.data.senderMobile,
          senderAddress: previous?.senderAddress || parsedDelivery.data.senderAddress,
          senderCity: previous?.senderCity || parsedDelivery.data.senderCity,
          senderState: previous?.senderState || parsedDelivery.data.senderState,
          senderPincode: previous?.senderPincode || parsedDelivery.data.senderPincode,
        };
        const checkedSender = senderDetailsSchema.safeParse(sender);
        if (!checkedSender.success) {
          throw new AppError(
            'Complete your customer contact information before checkout',
            400,
            'INCOMPLETE_SENDER_DETAILS',
            {
              errors: checkedSender.error.issues.map((issue) => ({
                field: issue.path.join('.'),
                message: issue.message,
              })),
            }
          );
        }
        Object.assign(deliverySnapshot, checkedSender.data, { deliveryAddressSource: 'OTHER' });
        const snapshot = {
          baseAmount: quote.raw.serviceFee,
          stampPaperCost: quote.raw.stampPaperCost,
          totalAmount: quote.raw.total,
          courierCharge: new Prisma.Decimal(quote.courierCharge!),
          pricingVersion: quote.pricingVersion,
          quotationVersion: quote.quotationVersion,
          pricingSnapshot: {
            agreementAmount: quote.agreementAmount!,
            serviceFee: quote.serviceFee,
            stampPaperCost: quote.stampPaperCost,
            courierCharge: quote.courierCharge!,
            originalAmount: quote.originalAmount,
            agentCodeDiscount: quote.agentCodeDiscount,
            totalAmount: quote.totalAmount,
            deliveryRegion: quote.deliveryRegion!,
            pricingVersion: quote.pricingVersion!,
            quotationVersion: quote.quotationVersion!,
          },
          currency: 'INR',
          stampPaperOptionId: quote.raw.option?.id ?? null,
          stampPaperValue: quote.raw.option?.stampValue ?? null,
          stampPaperLabel: quote.raw.option?.label ?? null,
          brokerId: agreement.brokerId,
          referralCode: agreement.broker?.agentCode ?? null,
          ...deliverySnapshot,
          deliveryConfirmedAt: new Date(),
        };

        const existing = await tx.order.findUnique({ where: { agreementId } });
        if (existing) {
          if (
            existing.status !== 'PENDING_PAYMENT' ||
            existing.paidAt ||
            (await tx.payment.count({ where: { orderId: existing.id, status: 'COMPLETED' } }))
          ) {
            throw new AppError(
              'An order already exists for this agreement',
              409,
              'ORDER_ALREADY_EXISTS',
              {
                orderId: existing.id,
                status: existing.status,
              }
            );
          }
          const updated = await tx.order.updateMany({
            where: { id: existing.id, status: 'PENDING_PAYMENT' },
            data: snapshot,
          });
          if (updated.count !== 1) {
            throw new AppError(
              'An order already exists for this agreement',
              409,
              'ORDER_ALREADY_EXISTS'
            );
          }
          return { id: existing.id, created: false };
        }

        const order = await (async () => {
          const created = await tx.order.create({
            data: {
              orderNumber: generateOrderNumber(),
              customerId,
              agreementId,
              status: 'PENDING_PAYMENT',
              ...snapshot,
            },
          });
          if (customized && agreement.customizedDetails?.sourceDocumentId) {
            await tx.document.updateMany({
              where: {
                id: agreement.customizedDetails?.sourceDocumentId,
                agreementId,
                documentType: 'CUSTOMIZED_SOURCE',
                status: 'ACTIVE',
              },
              data: { orderId: created.id },
            });
          }
          await tx.orderStatusHistory.create({
            data: {
              orderId: created.id,
              toStatus: 'PENDING_PAYMENT',
              actorType: 'CUSTOMER',
              note: 'Order created',
            },
          });
          await activityLog.record(
            {
              actorType: 'CUSTOMER',
              actorId: customerId,
              action: 'ORDER_CREATED',
              entityType: 'ORDER',
              entityId: created.id,
              metadata: { agreementId, totalAmount: snapshot.totalAmount.toFixed(2) },
            },
            tx
          );
          return created;
        })();
        return { id: order.id, created: true };
      },
      { timeout: 15000 }
    );
    return { order: await this.getCustomerOrder(customerId, result.id), created: result.created };
  }

  async getCustomerOrder(customerId: string, orderId: string) {
    const order = await prisma.order.findUnique({
      where: { id: orderId },
      select: {
        ...customerOrderSelect,
        customerId: true,
        statusHistory: {
          select: { fromStatus: true, toStatus: true, note: true, createdAt: true },
          orderBy: { createdAt: 'asc' },
        },
        payments: {
          select: {
            id: true,
            amount: true,
            currency: true,
            status: true,
            paymentMethod: true,
            razorpayOrderId: true,
            razorpayPaymentId: true,
            createdAt: true,
            paidAt: true,
            failureReason: true,
          },
          orderBy: { createdAt: 'desc' },
        },
        documents: { where: { status: 'ACTIVE' } },
      },
    });
    if (!order) throw new NotFoundError('Order not found');
    if (order.customerId !== customerId) {
      throw new ForbiddenError('You do not have permission to access this order');
    }
    const { customerId: _owner, documents, ...rest } = order;
    void _owner;
    return { ...rest, documents: documents.map(toPublicDocument) };
  }

  async listCustomerOrders(customerId: string, skip: number, take: number, status?: OrderStatus) {
    const where: Prisma.OrderWhereInput = {
      customerId,
      ...paidOrderWhere,
      ...(status ? { status } : {}),
    };
    const [items, total] = await prisma.$transaction([
      prisma.order.findMany({
        where,
        select: customerOrderSelect,
        orderBy: { createdAt: 'desc' },
        skip,
        take,
      }),
      prisma.order.count({ where }),
    ]);
    return { items, total };
  }

  async getTracking(customerId: string, orderId: string) {
    const order = await this.getCustomerOrder(customerId, orderId);
    const steps: OrderStatus[] = [
      'PAYMENT_CONFIRMED',
      'PROCESSING',
      'PRINTED',
      'DISPATCHED',
      'DELIVERED',
    ];
    const reached = new Set(order.statusHistory.map((h) => h.toStatus));
    const currentStep = steps.indexOf(order.status);
    const latestHistory = [...order.statusHistory].reverse();
    return {
      orderId: order.id,
      orderNumber: order.orderNumber,
      currentStatus: order.status,
      courierName: order.courierName,
      trackingNumber: order.trackingNumber,
      trackingUrl: order.trackingUrl,
      steps: steps.map((s, index) => {
        const completed = currentStep >= 0 ? index <= currentStep : reached.has(s);
        return {
          status: s,
          completed,
          at: completed
            ? (latestHistory.find((h) => h.toStatus === s)?.createdAt ??
              (s === 'PAYMENT_CONFIRMED' ? order.paidAt : null))
            : null,
        };
      }),
      history: order.statusHistory,
    };
  }

  /**
   * Apply a status transition. Enforces the transition table, is conditional on the current
   * status (safe under concurrent updates) and idempotent when the order is already in the
   * requested status.
   */
  async transition(
    orderId: string,
    toStatus: OrderStatus,
    actor: { type: ActorType; adminId?: string },
    options: {
      note?: string;
      courierName?: string;
      trackingNumber?: string;
      ipAddress?: string;
    } = {}
  ) {
    const order = await prisma.order.findUnique({ where: { id: orderId } });
    if (!order) throw new NotFoundError('Order not found');

    const requiresPayment =
      actor.type === 'ADMIN' &&
      (['PROCESSING', 'PRINTED', 'DISPATCHED', 'DELIVERED'] as OrderStatus[]).includes(toStatus);
    if (
      requiresPayment &&
      (!order.paidAt ||
        !(await prisma.payment.findFirst({
          where: { orderId, status: 'COMPLETED' },
          select: { id: true },
        })))
    ) {
      throw new AppError(
        'Payment must be confirmed before fulfillment can be updated',
        409,
        'ORDER_NOT_PAID'
      );
    }

    if (order.status === toStatus) {
      return { order, changed: false };
    }
    const allowed =
      actor.type === 'SYSTEM' && toStatus === 'PAYMENT_CONFIRMED'
        ? order.status === 'PENDING_PAYMENT'
        : ORDER_TRANSITIONS[order.status].includes(toStatus);
    if (!allowed) {
      throw new AppError(
        `Invalid status transition from ${order.status} to ${toStatus}`,
        400,
        'INVALID_STATUS_TRANSITION',
        { from: order.status, to: toStatus, allowed: ORDER_TRANSITIONS[order.status] }
      );
    }

    const tsField = STATUS_TIMESTAMP[toStatus];
    const data: Prisma.OrderUncheckedUpdateManyInput = { status: toStatus };
    if (tsField) (data as Record<string, unknown>)[tsField] = new Date();
    if (options.courierName !== undefined) data.courierName = options.courierName;
    if (options.trackingNumber !== undefined) data.trackingNumber = options.trackingNumber;

    const updated = await prisma.$transaction(async (tx) => {
      const res = await tx.order.updateMany({
        where: {
          id: orderId,
          status: order.status,
          ...(requiresPayment
            ? { paidAt: { not: null }, payments: { some: { status: 'COMPLETED' } } }
            : {}),
        },
        data,
      });
      if (res.count !== 1) {
        throw new AppError(
          'Order status changed concurrently. Please retry',
          409,
          'STATUS_CONFLICT'
        );
      }
      await tx.orderStatusHistory.create({
        data: {
          orderId,
          fromStatus: order.status,
          toStatus,
          note: options.note,
          actorType: actor.type,
          adminId: actor.adminId,
        },
      });
      if (toStatus === 'CANCELLED') {
        await tx.commission.updateMany({
          where: { orderId, status: { in: ['PENDING', 'APPROVED'] } },
          data: { status: 'CANCELLED', cancelledAt: new Date() },
        });
      }
      await activityLog.record(
        {
          actorType: actor.type,
          actorId: actor.adminId ?? null,
          action: 'ORDER_STATUS_CHANGED',
          entityType: 'ORDER',
          entityId: orderId,
          metadata: { from: order.status, to: toStatus, note: options.note ?? null },
          ipAddress: options.ipAddress,
        },
        tx
      );
      return tx.order.findUniqueOrThrow({ where: { id: orderId } });
    });

    await notificationService.notifyCustomer({
      customerId: order.customerId,
      event: `ORDER_${toStatus}`,
      title: `Order ${order.orderNumber}: ${toStatus.replace('_', ' ').toLowerCase()}`,
      message: STATUS_MESSAGES[toStatus],
      metadata: { orderId, status: toStatus },
    });

    return { order: updated, changed: true };
  }
}

export const orderService = new OrderService();
