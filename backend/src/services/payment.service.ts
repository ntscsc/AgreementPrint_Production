/**
 * Razorpay payments (Objective 15) and auditable payment records (Objective 25).
 *
 * Never trusted from the client: amount, payment status, success callbacks.
 *  - Amounts come from the order's server-side pricing snapshot.
 *  - Checkout callbacks are accepted only with a valid HMAC signature AND the payment is
 *    re-fetched from Razorpay to confirm status, order and amount.
 *  - Webhooks are accepted only with a valid webhook signature over the raw body.
 * Capture handling is idempotent: retries and webhook+callback races record the payment,
 * confirm the order and create the commission exactly once.
 */

import crypto from 'crypto';
import { Payment, Prisma } from '@prisma/client';
import prisma from '../config/database';
import config from '../config/env';
import { AppError, ForbiddenError, NotFoundError } from '../utils/AppError';
import { providers } from './providers';
import { GatewayPayment, verifyWebhookSignature } from './providers/razorpay.gateway';
import { pricingService, toPaise } from './pricing.service';
import { activityLog } from './activity-log.service';
import { notificationService } from './notification.service';
import logger from '../utils/logger';
import { queuePaidWord } from './agreement-word.service';
import { checkoutDeliverySchema } from '../validators/delivery.validator';

type Source = 'checkout_callback' | 'webhook' | 'admin_reconciliation' | 'customer_reconciliation';

export const publicPaymentSelect = {
  id: true,
  orderId: true,
  razorpayOrderId: true,
  razorpayPaymentId: true,
  amount: true,
  currency: true,
  status: true,
  paymentMethod: true,
  signatureVerified: true,
  verifiedAt: true,
  failureCode: true,
  failureReason: true,
  failedAt: true,
  createdAt: true,
  updatedAt: true,
  paidAt: true,
} satisfies Prisma.PaymentSelect;

interface WebhookPaymentEntity {
  id: string;
  order_id: string;
  amount: number;
  currency: string;
  status: string;
  method?: string;
  error_code?: string | null;
  error_description?: string | null;
}

interface WebhookEvent {
  event?: string;
  payload?: { payment?: { entity?: WebhookPaymentEntity } };
}

export class PaymentService {
  private gateway() {
    return providers.getPaymentGateway();
  }

  private async loadOwnedOrder(
    customerId: string,
    orderId: string,
    db: Prisma.TransactionClient = prisma,
  ) {
    const order = await db.order.findUnique({ where: { id: orderId } });
    if (!order) throw new NotFoundError('Order not found');
    if (order.customerId !== customerId) {
      throw new ForbiddenError('You do not have permission to access this order');
    }
    return order;
  }

  /** Fetch actual gateway state. Failed browser/attempt status never implies order cancellation. */
  async reconcileForAdmin(orderId: string, adminId: string) {
    const order = await prisma.order.findUnique({
      where: { id: orderId },
      include: { payments: true },
    });
    if (!order) throw new NotFoundError('Order not found');
    if (
      order.paidAt ||
      order.payments.some((payment) => ['COMPLETED', 'REFUNDED'].includes(payment.status))
    )
      return {
        locked: true,
        message:
          'A payment is already recorded for this request. Its quotation and amount remain locked; inspect the fulfillment/payment history.',
      };
    const attempts = order.payments.filter((payment) => !!payment.razorpayOrderId);
    if (!attempts.length)
      return {
        locked: false,
        message:
          'No actual Razorpay order is associated with this request. An unpaid local order or local pending payment alone does not prevent publishing its first quotation.',
      };
    const gateway = this.gateway();
    if (!gateway.isConfigured() || !gateway.fetchOrder || !gateway.fetchOrderPayments)
      throw new AppError(
        'Gateway reconciliation is unavailable. Check the Razorpay test-mode account configuration; no lock was removed.',
        503,
        'PAYMENT_RECONCILIATION_UNAVAILABLE',
      );
    const states = [];
    for (const payment of attempts) {
      const actual = await gateway.fetchOrder(payment.razorpayOrderId!);
      if (
        actual.id !== payment.razorpayOrderId ||
        actual.amount !== toPaise(new Prisma.Decimal(payment.amount)) ||
        actual.currency !== payment.currency
      )
        throw new AppError(
          'Gateway order does not match the stored payment snapshot. Reconciliation requires support review; no amount was changed.',
          409,
          'PAYMENT_RECONCILIATION_MISMATCH',
        );
      const payments = await gateway.fetchOrderPayments(actual.id);
      for (const actualPayment of payments) {
        if (actualPayment.orderId !== actual.id)
          throw new AppError(
            'Gateway payment association mismatch',
            409,
            'PAYMENT_RECONCILIATION_MISMATCH',
          );
        await this.applyGatewayPayment(payment, actualPayment, 'admin_reconciliation');
      }
      states.push({
        gatewayOrderId: actual.id,
        status: actual.status,
        attemptStatuses: payments.map((p) => p.status),
      });
    }
    await activityLog.record({
      actorType: 'ADMIN',
      actorId: adminId,
      action: 'PAYMENT_RECONCILED',
      entityType: 'ORDER',
      entityId: orderId,
      metadata: { states },
    });
    const latest = await prisma.order.findUniqueOrThrow({ where: { id: orderId } });
    return {
      locked: true,
      states,
      message: latest.paidAt
        ? 'Captured payment verified from Razorpay and reconciled. The original quotation remains locked; continue fulfillment.'
        : 'Gateway status checked. This Razorpay order remains linked to the saved checkout. Failed or abandoned attempts do not cancel a created/attempted order. Ask the customer to resume that checkout, or contact support for an approved gateway reconciliation before replacing the quotation.',
    };
  }

  /** Reconcile owned snapshots with the gateway. Browser events never authorize a retry. */
  async reconcileCustomer(customerId: string, orderId: string) {
    const order = await this.loadOwnedOrder(customerId, orderId);
    if (order.paidAt || order.status !== 'PENDING_PAYMENT') return { status: 'LOCKED' };
    const attempts = await prisma.payment.findMany({
      where: { orderId, razorpayOrderId: { not: null } },
    });
    if (!attempts.length) return { status: 'READY' };
    const gateway = this.gateway();
    if (!gateway.fetchOrder || !gateway.fetchOrderPayments)
      throw new AppError('Payment status unavailable', 503, 'RECONCILIATION_UNAVAILABLE');
    let status: 'READY' | 'FAILED' | 'PENDING' = 'READY';
    for (const payment of attempts) {
      if (payment.status === 'COMPLETED' || payment.status === 'REFUNDED')
        return { status: 'LOCKED' };
      const actual = await gateway.fetchOrder(payment.razorpayOrderId!);
      if (
        actual.id !== payment.razorpayOrderId ||
        actual.amount !== toPaise(new Prisma.Decimal(payment.amount)) ||
        actual.currency !== payment.currency
      )
        throw new AppError('Payment snapshot mismatch', 409, 'PAYMENT_SNAPSHOT_LOCKED');
      const items = await gateway.fetchOrderPayments(actual.id);
      for (const item of items) {
        if (
          item.orderId !== actual.id ||
          item.amount !== actual.amount ||
          item.currency !== actual.currency
        )
          throw new AppError('Gateway payment mismatch', 409, 'PAYMENT_SNAPSHOT_LOCKED');
      }
      // Captures take precedence, even if Razorpay returns an older failed attempt first.
      const captured = items.find((item) => item.status === 'captured');
      if (captured) {
        await this.applyGatewayPayment(payment, captured, 'customer_reconciliation');
        const latest = await this.loadOwnedOrder(customerId, orderId);
        return { status: latest.paidAt ? 'LOCKED' : 'PENDING' };
      }
      // The order can reflect capture before its payment list catches up.
      if (
        !['created', 'attempted'].includes(actual.status) ||
        (actual.amountPaid !== undefined && actual.amountPaid !== 0) ||
        (actual.attempts !== undefined &&
          (!Number.isSafeInteger(actual.attempts) || actual.attempts < 0 || actual.attempts > items.length)) ||
        // A signed failure can arrive before the attempt appears in the list.
        // An unmatched authorization, unlike a failed attempt, must keep its lock.
        (payment.status !== 'FAILED' &&
          payment.razorpayPaymentId &&
          !items.some((item) => item.id === payment.razorpayPaymentId))
      ) {
        status = 'PENDING';
        continue;
      }
      const authorized = items.find((item) => item.status === 'authorized');
      if (authorized && payment.status === 'PENDING')
        await this.applyGatewayPayment(payment, authorized, 'customer_reconciliation');
      if (
        items.length &&
        items.every((item) => item.status === 'failed') &&
        payment.status !== 'FAILED'
      ) {
        const failed = items.find((item) => item.id === payment.razorpayPaymentId) ?? items[0];
        await this.applyGatewayPayment(payment, failed, 'customer_reconciliation');
      }
      const stillAuthorized =
        payment.status === 'PROCESSING' &&
        !items.some((item) => item.id === payment.razorpayPaymentId && item.status === 'failed');
      if (
        stillAuthorized ||
        items.some((item) => item.status !== 'failed') ||
        (!items.length && actual.status !== 'created')
      ) {
        status = 'PENDING';
      } else if ((items.length || payment.status === 'FAILED') && status === 'READY') {
        status = 'FAILED';
      }
    }
    // A webhook may have committed during the provider round trip.
    const latest = await this.loadOwnedOrder(customerId, orderId);
    if (latest.paidAt || latest.status !== 'PENDING_PAYMENT') return { status: 'LOCKED' };
    return { status };
  }

  async initiate(customerId: string, orderId: string) {
    const check = await this.reconcileCustomer(customerId, orderId);
    if (!['READY', 'FAILED'].includes(check.status))
      throw new AppError('Check payment status before retrying.', 409, 'PAYMENT_PENDING');
    const gateway = this.gateway();
    if (!gateway.isConfigured()) {
      throw new AppError(
        'Payment gateway is not configured',
        503,
        'PAYMENT_GATEWAY_NOT_CONFIGURED',
      );
    }
    return prisma.$transaction(
      async (tx) => {
        await tx.$queryRaw`SELECT a.id FROM agreements a JOIN orders o ON o."agreementId" = a.id WHERE o.id = ${orderId} AND o."customerId" = ${customerId} FOR UPDATE OF a`;
        // Serialize checkout attempts across server instances before contacting the gateway.
        await tx.$queryRaw`SELECT id FROM orders WHERE id = ${orderId} AND "customerId" = ${customerId} FOR UPDATE`;
        const order = await this.loadOwnedOrder(customerId, orderId, tx);
        if (
          order.status !== 'PENDING_PAYMENT' ||
          order.paidAt ||
          (await tx.payment.count({ where: { orderId, status: 'COMPLETED' } }))
        ) {
          throw new AppError('This order is not awaiting payment', 409, 'ORDER_NOT_PAYABLE', {
            status: order.status,
          });
        }
        const delivery = checkoutDeliverySchema.omit({ deliveryRegion: true }).safeParse(order);
        if (!delivery.success) {
          throw new AppError(
            'Complete the delivery details before payment',
            409,
            'DELIVERY_DETAILS_REQUIRED',
            {
              errors: delivery.error.issues.map((issue) => ({
                field: issue.path.join('.'),
                message: issue.message,
              })),
            },
          );
        }
        const amount = new Prisma.Decimal(order.totalAmount);
        const agreement = await tx.agreement.findUniqueOrThrow({
          where: { id: order.agreementId },
          include: {
            agreementType: true,
            customizedDetails: true,
            broker: true,
          },
        });
        if (
          agreement.agreementType.code === 'CUSTOMIZED_LEGAL' &&
          (!agreement.customizedDetails?.quotationPublishedAt ||
            !agreement.customizedDetails.quotationAmount?.gt(0))
        )
          throw new AppError(
            'The administrator must publish a valid quotation before payment can be initiated. Existing legacy gateway attempts require administrator reconciliation.',
            409,
            'QUOTATION_REQUIRED',
          );
        if (
          agreement.agreementType.code === 'CUSTOMIZED_LEGAL' &&
          order.quotationVersion !== agreement.customizedDetails!.quotationVersion
        ) {
          throw new AppError(
            'The quotation revision no longer matches this payment snapshot. Ask the administrator to reconcile the request before retrying payment.',
            409,
            'QUOTATION_SNAPSHOT_CONFLICT',
          );
        }
        if (agreement.status !== 'SUBMITTED') {
          throw new AppError(
            'Agreement is not eligible for payment',
            409,
            'AGREEMENT_NOT_COMPLETED',
          );
        }
        if (order.currency !== 'INR') {
          throw new AppError('Only INR payments are supported', 409, 'INVALID_ORDER_CURRENCY');
        }
        if (amount.lt(1)) {
          throw new AppError(
            'Payable amount must be at least INR 1.00',
            409,
            'INVALID_ORDER_AMOUNT',
          );
        }

        if (agreement.agreementType.code === 'SHOP_LEASE') {
          await pricingService.quote(agreement.agreementTypeId, agreement.stampPaperOptionId,
            agreement.id, undefined, tx, agreement.broker);
        }

        // Idempotency: reuse an open gateway order for the same amount
        const open = await tx.payment.findFirst({
          where: {
            orderId,
            status: { in: ['PENDING', 'PROCESSING', 'FAILED'] },
            razorpayOrderId: { not: null },
          },
          orderBy: { createdAt: 'desc' },
        });
        if (!open) {
          const current = await pricingService.quote(
            agreement.agreementTypeId,
            agreement.stampPaperOptionId,
            agreement.id,
            {
              deliveryRegion: order.deliveryRegion ?? undefined,
              deliveryPincode: order.deliveryPincode!,
              deliveryCity: order.deliveryCity!,
              deliveryState: order.deliveryState!,
            },
            tx,
            agreement.broker,
          );
          if (
            agreement.brokerId !== order.brokerId ||
            (agreement.broker?.agentCode ?? null) !== order.referralCode ||
            current.pricingVersion !== order.pricingVersion ||
            current.quotationVersion !== order.quotationVersion ||
            (current.raw.option?.id ?? null) !== order.stampPaperOptionId ||
            (current.raw.option?.stampValue ?? null) !== order.stampPaperValue ||
            !current.raw.total.equals(amount)
          )
            throw new AppError(
              'Pricing changed. Return to checkout and review the latest amount.',
              409,
              'PRICING_CHANGED',
            );
        }
        let payment: Payment;
        if (
          open &&
          new Prisma.Decimal(open.amount).equals(amount) &&
          open.currency === order.currency
        ) {
          if (open.status === 'PROCESSING')
            throw new AppError('Payment verification pending', 409, 'PAYMENT_PENDING');
          payment = open;
        } else {
          if (open)
            throw new AppError(
              'Check the original order before retrying.',
              409,
              'PAYMENT_SNAPSHOT_LOCKED',
            );
          payment = await tx.payment.create({
            data: { orderId, amount, currency: order.currency, status: 'PENDING' },
          });
          const gatewayOrder = await gateway.createOrder({
            amountPaise: toPaise(amount),
            currency: order.currency,
            receipt: order.orderNumber,
            notes: { orderId: order.id, orderNumber: order.orderNumber, paymentId: payment.id },
          });
          if (
            !gatewayOrder.id ||
            gatewayOrder.amount !== toPaise(amount) ||
            gatewayOrder.currency !== order.currency
          ) {
            throw new AppError(
              'Payment gateway returned an unexpected amount',
              502,
              'PAYMENT_GATEWAY_ERROR',
            );
          }
          payment = await tx.payment.update({
            where: { id: payment.id },
            data: {
              orderId,
              razorpayOrderId: gatewayOrder.id,
              amount,
              currency: order.currency,
              status: 'PENDING',
              gatewayResponse: {
                order: {
                  id: gatewayOrder.id,
                  status: gatewayOrder.status,
                  receipt: gatewayOrder.receipt,
                },
              },
            },
          });
          await activityLog.record(
            {
              actorType: 'CUSTOMER',
              actorId: customerId,
              action: 'PAYMENT_INITIATED',
              entityType: 'PAYMENT',
              entityId: payment.id,
              metadata: { orderId, razorpayOrderId: gatewayOrder.id, amount: amount.toFixed(2) },
            },
            tx,
          );
        }

        return {
          paymentId: payment.id,
          keyId: gateway.getKeyId(),
          razorpayOrderId: payment.razorpayOrderId,
          amount: toPaise(amount),
          currency: payment.currency,
          orderId: order.id,
          orderNumber: order.orderNumber,
        };
      },
      { timeout: 20000 },
    );
  }

  /** Verify the Razorpay Checkout success callback. */
  async verifyCheckout(
    customerId: string,
    input: {
      razorpayOrderId: string;
      razorpayPaymentId: string;
      razorpaySignature: string;
    },
    ipAddress?: string,
  ) {
    const gateway = this.gateway();
    if (!gateway.isConfigured()) {
      throw new AppError(
        'Payment gateway is not configured',
        503,
        'PAYMENT_GATEWAY_NOT_CONFIGURED',
      );
    }
    const payment = await prisma.payment.findUnique({
      where: { razorpayOrderId: input.razorpayOrderId },
      include: { order: true },
    });
    if (!payment) throw new NotFoundError('Payment not found');
    if (payment.order.customerId !== customerId) {
      throw new ForbiddenError('You do not have permission to access this payment');
    }

    if (
      !gateway.verifyPaymentSignature(
        input.razorpayOrderId,
        input.razorpayPaymentId,
        input.razorpaySignature,
      )
    ) {
      await activityLog.record({
        actorType: 'CUSTOMER',
        actorId: customerId,
        action: 'PAYMENT_SIGNATURE_INVALID',
        entityType: 'PAYMENT',
        entityId: payment.id,
        metadata: { razorpayPaymentId: input.razorpayPaymentId },
        ipAddress,
      });
      throw new AppError('Payment verification failed', 400, 'INVALID_PAYMENT_SIGNATURE');
    }

    if (payment.status === 'COMPLETED') {
      if (payment.razorpayPaymentId === input.razorpayPaymentId) {
        return this.getPublicPayment(payment.id); // idempotent retry
      }
      throw new AppError('This order has already been paid', 409, 'PAYMENT_ALREADY_COMPLETED');
    }

    const gatewayPayment = await gateway.fetchPayment(input.razorpayPaymentId);
    if (gatewayPayment.id !== input.razorpayPaymentId) {
      throw new AppError('Gateway payment identifier mismatch', 400, 'PAYMENT_ID_MISMATCH');
    }
    await this.applyGatewayPayment(payment, gatewayPayment, 'checkout_callback');
    return this.getPublicPayment(payment.id);
  }

  /** Client-reported checkout failure. Informational only: it can never mark a payment paid. */
  async reportFailure(
    customerId: string,
    input: { razorpayOrderId: string; code?: string; description?: string },
  ) {
    const payment = await prisma.payment.findUnique({
      where: { razorpayOrderId: input.razorpayOrderId },
      include: { order: true },
    });
    if (!payment) throw new NotFoundError('Payment not found');
    if (payment.order.customerId !== customerId) {
      throw new ForbiddenError('You do not have permission to access this payment');
    }
    // Browser reports are informational. Only signed gateway data changes payment state.
    await activityLog.record({
      actorType: 'CUSTOMER',
      actorId: customerId,
      action: 'CHECKOUT_NOT_COMPLETED',
      entityType: 'PAYMENT',
      entityId: payment.id,
      metadata: { code: input.code ?? 'CHECKOUT_FAILED' },
    });
    return this.getPublicPayment(payment.id);
  }

  /** Razorpay webhook. Requires a valid signature over the exact raw body. */
  async handleWebhook(
    rawBody: Buffer | undefined,
    signature: string | undefined,
  ): Promise<{ handled: boolean; event?: string }> {
    if (
      !config.razorpay.webhookSecret ||
      (config.razorpay.keyId.startsWith('rzp_live_') &&
        !(config.razorpay.allowLive && config.nodeEnv === 'production'))
    ) {
      throw new AppError(
        'Payment webhook is not configured',
        503,
        'PAYMENT_WEBHOOK_NOT_CONFIGURED',
      );
    }
    if (
      !rawBody ||
      !signature ||
      !verifyWebhookSignature(rawBody, signature, config.razorpay.webhookSecret)
    ) {
      throw new AppError('Invalid webhook signature', 400, 'INVALID_WEBHOOK_SIGNATURE');
    }

    let event: WebhookEvent;
    try {
      event = JSON.parse(rawBody.toString('utf8')) as WebhookEvent;
    } catch {
      throw new AppError('Invalid webhook payload', 400, 'INVALID_WEBHOOK_PAYLOAD');
    }

    if (!event || typeof event !== 'object') {
      throw new AppError('Invalid webhook payload', 400, 'INVALID_WEBHOOK_PAYLOAD');
    }
    // A durable receipt in the existing audit table deduplicates exact signed deliveries.
    // State transitions remain conditional, so a crash before this receipt is safe to retry.
    const receiptId =
      'razorpay-webhook:' + crypto.createHash('sha256').update(rawBody).digest('hex');
    if (await prisma.activityLog.findUnique({ where: { id: receiptId } })) {
      return { handled: true, event: event.event };
    }
    const entity = event.payload?.payment?.entity;
    if (!entity || !entity.order_id) {
      return { handled: false, event: event.event };
    }
    if (
      typeof entity.order_id !== 'string' ||
      typeof entity.id !== 'string' ||
      !entity.id ||
      !Number.isSafeInteger(entity.amount) ||
      typeof entity.currency !== 'string' ||
      typeof entity.status !== 'string'
    ) {
      throw new AppError('Invalid webhook payment', 400, 'INVALID_WEBHOOK_PAYLOAD');
    }

    const payment = await prisma.payment.findUnique({
      where: { razorpayOrderId: entity.order_id },
    });
    if (!payment) {
      logger.warn('Webhook for unknown Razorpay order', { razorpayOrderId: entity.order_id });
      return { handled: false, event: event.event };
    }

    const gatewayPayment: GatewayPayment = {
      id: entity.id,
      orderId: entity.order_id,
      amount: entity.amount,
      currency: entity.currency,
      status: entity.status,
      method: entity.method,
      errorCode: entity.error_code ?? null,
      errorDescription: null,
    };

    switch (event.event) {
      case 'payment.captured':
      case 'order.paid':
      case 'payment.failed':
      case 'payment.authorized':
        await this.applyGatewayPayment(payment, gatewayPayment, 'webhook');
        await prisma.activityLog.createMany({
          skipDuplicates: true,
          data: {
            id: receiptId,
            actorType: 'SYSTEM',
            action: 'RAZORPAY_WEBHOOK_PROCESSED',
            entityType: 'PAYMENT',
            entityId: payment.id,
            metadata: { event: event.event },
          },
        });
        return { handled: true, event: event.event };
      default:
        return { handled: false, event: event.event };
    }
  }

  /** Apply the authoritative gateway state of a payment to our records. */
  private async applyGatewayPayment(
    payment: Payment,
    gp: GatewayPayment,
    source: Source,
  ): Promise<void> {
    if (gp.orderId !== payment.razorpayOrderId) {
      throw new AppError('Payment does not belong to this order', 400, 'PAYMENT_ORDER_MISMATCH');
    }
    const expectedPaise = toPaise(new Prisma.Decimal(payment.amount));
    if (gp.amount !== expectedPaise || gp.currency !== payment.currency) {
      await this.markFailed(
        payment.id,
        'AMOUNT_MISMATCH',
        `Expected ${expectedPaise} ${payment.currency}, received ${gp.amount} ${gp.currency}`,
        source,
      );
      throw new AppError('Payment amount does not match the order', 400, 'PAYMENT_AMOUNT_MISMATCH');
    }

    if (gp.status === 'captured') {
      await this.markCaptured(payment.id, gp, source);
    } else if (gp.status === 'authorized') {
      await prisma.payment.updateMany({
        where: { id: payment.id, status: 'PENDING' },
        data: {
          status: 'PROCESSING',
          razorpayPaymentId: gp.id,
          signatureVerified: true,
          verifiedAt: new Date(),
          verificationSource: source,
        },
      });
    } else if (gp.status === 'failed') {
      await this.markFailed(
        payment.id,
        gp.errorCode ?? 'PAYMENT_FAILED',
        'Payment attempt failed at gateway',
        source,
        gp.id,
      );
    }
  }

  private async markCaptured(paymentId: string, gp: GatewayPayment, source: Source): Promise<void> {
    const result = await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT o.id FROM orders o JOIN payments p ON p."orderId" = o.id WHERE p.id = ${paymentId} FOR UPDATE OF o`;
      const updated = await tx.payment.updateMany({
        where: { id: paymentId, status: { notIn: ['COMPLETED', 'REFUNDED'] } },
        data: {
          status: 'COMPLETED',
          razorpayPaymentId: gp.id,
          paymentMethod: gp.method ?? null,
          signatureVerified: true,
          verifiedAt: new Date(),
          verificationSource: source,
          paidAt: new Date(),
          failureCode: null,
          failureReason: null,
          gatewayResponse: {
            payment: { id: gp.id, status: gp.status, method: gp.method ?? null, amount: gp.amount },
          },
        },
      });
      if (updated.count !== 1) return null; // already captured: idempotent no-op

      const payment = await tx.payment.findUniqueOrThrow({
        where: { id: paymentId },
        include: { order: { include: { agreement: { include: { broker: true } } } } },
      });
      const order = payment.order;
      const broker = order.agreement.broker;

      const matchesCurrentPrice = payment.amount.equals(order.totalAmount);
      if (order.status === 'PENDING_PAYMENT' && matchesCurrentPrice) {
        await tx.order.update({
          where: { id: order.id },
          data: {
            status: 'PAYMENT_CONFIRMED',
            paidAt: new Date(),
            brokerId: broker?.id ?? null,
            referralCode: broker?.agentCode ?? null,
          },
        });
        await tx.orderStatusHistory.create({
          data: {
            orderId: order.id,
            fromStatus: 'PENDING_PAYMENT',
            toStatus: 'PAYMENT_CONFIRMED',
            actorType: 'SYSTEM',
            note: 'Payment captured',
          },
        });

        if (broker) {
          const rate = new Prisma.Decimal(broker.commissionRate);
          const snapshot = order.pricingSnapshot as Prisma.JsonObject | null;
          const originalAmount =
            typeof snapshot?.originalAmount === 'string'
              ? new Prisma.Decimal(snapshot.originalAmount)
              : new Prisma.Decimal(order.totalAmount);
          const orderAmount = originalAmount.minus(order.courierCharge ?? 0);
          await tx.commission.upsert({
            where: { orderId: order.id },
            update: {},
            create: {
              orderId: order.id,
              brokerId: broker.id,
              orderAmount,
              commissionRate: rate,
              commissionAmount: orderAmount.mul(rate).div(100).toDecimalPlaces(2),
              status: 'PENDING',
            },
          });
        }
      } else {
        // A cancelled order or a capture against an old price requires reconciliation.
        await activityLog.record(
          {
            actorType: 'SYSTEM',
            action: matchesCurrentPrice
              ? 'PAYMENT_CAPTURED_FOR_NON_PENDING_ORDER'
              : 'PAYMENT_CAPTURED_AT_STALE_PRICE',
            entityType: 'ORDER',
            entityId: order.id,
            metadata: {
              paymentId,
              orderStatus: order.status,
              capturedAmount: payment.amount.toFixed(2),
              currentTotal: order.totalAmount.toFixed(2),
            },
          },
          tx,
        );
      }

      await activityLog.record(
        {
          actorType: 'SYSTEM',
          action: 'PAYMENT_CAPTURED',
          entityType: 'PAYMENT',
          entityId: paymentId,
          metadata: { orderId: order.id, razorpayPaymentId: gp.id, amount: gp.amount, source },
        },
        tx,
      );
      return {
        customerId: order.customerId, orderNumber: order.orderNumber, orderId: order.id,
        generateWord: !!order.agreementWordPlan && order.status === 'PENDING_PAYMENT' && matchesCurrentPrice,
      };
    });

    if (result) {
      logger.info('Payment capture recorded', {
        orderReference: result.orderNumber,
        source,
        outcome: 'committed',
      });
      try {
        if (result.generateWord) queuePaidWord(result.orderId);
      } catch {
        logger.warn('Paid Word scheduling failed', { orderReference: result.orderNumber });
      }
      await notificationService.notifyCustomer({
        customerId: result.customerId,
        event: 'PAYMENT_RECEIVED',
        title: `Payment received for order ${result.orderNumber}`,
        message: 'Payment received. Your order is confirmed.',
        metadata: { orderId: result.orderId, paymentId },
        })
        .catch(() =>
          logger.warn('Payment notification failed', { orderReference: result.orderNumber }),
        );
    }
  }

  private async markFailed(
    paymentId: string,
    code: string,
    reason: string,
    source: Source,
    razorpayPaymentId?: string,
  ): Promise<void> {
    const updated = await prisma.payment.updateMany({
      where: {
        id: paymentId,
        status: { in: ['PENDING', 'PROCESSING'] },
        ...(razorpayPaymentId ? { OR: [{ razorpayPaymentId: null }, { razorpayPaymentId }] } : {}),
      },
      data: {
        status: 'FAILED',
        failureCode: code.slice(0, 100),
        failureReason: reason.slice(0, 500),
        failedAt: new Date(),
        verificationSource: source,
        ...(razorpayPaymentId ? { razorpayPaymentId } : {}),
      },
    });
    if (updated.count === 1) {
      await activityLog.record({
        actorType: 'SYSTEM',
        action: 'PAYMENT_FAILED',
        entityType: 'PAYMENT',
        entityId: paymentId,
        metadata: { code, reason, source },
      });
    }
  }

  async getPublicPayment(paymentId: string) {
    return prisma.payment.findUniqueOrThrow({
      where: { id: paymentId },
      select: publicPaymentSelect,
    });
  }

  async listForCustomer(customerId: string, skip: number, take: number) {
    const where: Prisma.PaymentWhereInput = { order: { customerId } };
    const [items, total] = await prisma.$transaction([
      prisma.payment.findMany({
        where,
        select: { ...publicPaymentSelect, order: { select: { orderNumber: true } } },
        orderBy: { createdAt: 'desc' },
        skip,
        take,
      }),
      prisma.payment.count({ where }),
    ]);
    return { items, total };
  }
}

export const paymentService = new PaymentService();
