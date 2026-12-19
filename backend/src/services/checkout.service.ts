/**
 * Customer checkout preparation on a completed agreement:
 * stamp paper selection (Objective 14) and agent/broker referral code (Objective 16).
 * Both are locked once the order is paid (committed).
 */

import prisma from '../config/database';
import { storedDeliveryRegion } from './pricing-configuration.service';
import { Prisma } from '@prisma/client';
import { AppError, NotFoundError } from '../utils/AppError';
import { agreementLifecycle, AgreementFull } from './agreement-lifecycle.service';
import { pricingService } from './pricing.service';
import { activityLog } from './activity-log.service';

const LOCKED_ORDER_STATUSES = [
  'PAYMENT_CONFIRMED',
  'PROCESSING',
  'PRINTED',
  'DISPATCHED',
  'DELIVERED',
];

export const normalizeAgentCode = (code: string): string => code.trim().toUpperCase();

export class CheckoutService {
  private async saveSelection(
    agreementId: string,
    customerId: string,
    data: Prisma.AgreementUncheckedUpdateInput,
  ) {
    await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM agreements WHERE id = ${agreementId} AND "customerId" = ${customerId} FOR UPDATE`;
      const agreement = await tx.agreement.findUniqueOrThrow({
        where: { id: agreementId },
        include: { order: true },
      });
      this.assertCheckoutOpen(agreement as unknown as AgreementFull);
      if (
        agreement.order &&
        (await tx.payment.count({
          where: { orderId: agreement.order.id, razorpayOrderId: { not: null } },
        }))
      )
        throw new AppError(
          'Payment has locked checkout details. Resume payment or contact support.',
          409,
          'PAYMENT_SNAPSHOT_LOCKED',
        );
      await tx.agreement.update({ where: { id: agreementId }, data });
    });
  }

  private assertCheckoutOpen(agreement: AgreementFull): void {
    if (agreement.order && LOCKED_ORDER_STATUSES.includes(agreement.order.status)) {
      throw new AppError(
        'This agreement has already been paid for and can no longer be changed',
        409,
        'AGREEMENT_COMMITTED',
      );
    }
    if (agreement.order && agreement.order.status === 'CANCELLED') {
      throw new AppError('The order for this agreement was cancelled', 409, 'ORDER_CANCELLED');
    }
  }

  async selectStampPaper(agreementId: string, customerId: string, optionCode: string) {
    const agreement = await agreementLifecycle.loadOwned(agreementId, customerId);
    this.assertCheckoutOpen(agreement);
    if (
      agreement.order &&
      (await prisma.payment.count({
        where: { orderId: agreement.order.id, razorpayOrderId: { not: null } },
      }))
    )
      throw new AppError(
        'An existing payment attempt has locked checkout details. Resume payment or contact support.',
        409,
        'PAYMENT_SNAPSHOT_LOCKED',
      );
    if (agreement.agreementType.code === 'CUSTOMIZED_LEGAL') {
      throw new AppError(
        'Customized agreements do not use stamp paper',
        400,
        'STAMP_PAPER_NOT_APPLICABLE',
      );
    }
    if (agreement.agreementType.code === 'SHOP_LEASE') {
      const pricing = await this.getPricing(agreementId, customerId);
      if ('awaitingShopLeaseApproval' in pricing)
        throw new AppError('Shop Lease checkout is awaiting wording and pricing approval.', 409, 'SHOP_LEASE_PRICING_PENDING');
    }
    const option = await pricingService.resolveOption(optionCode, agreement.agreementType.code);

    await this.saveSelection(agreementId, customerId, {
      stampPaperOptionId: option.id,
      stampPaperValue: option.stampValue,
    });
    await activityLog.record({
      actorType: 'CUSTOMER',
      actorId: customerId,
      action: 'STAMP_PAPER_SELECTED',
      entityType: 'AGREEMENT',
      entityId: agreementId,
      metadata: { optionCode: option.code },
    });
    return this.getPricing(agreementId, customerId);
  }

  async getPricing(
    agreementId: string,
    customerId: string,
    delivery?: {
      deliveryRegion?: string;
      deliveryPincode?: string;
      deliveryCity?: string;
      deliveryState?: string;
    },
  ) {
    const agreement = await agreementLifecycle.loadOwned(agreementId, customerId);
    const order = await prisma.order.findUnique({
      where: { agreementId },
      include: { payments: { where: { razorpayOrderId: { not: null } }, select: { id: true } } },
    });
    if (
      agreement.agreementType.code === 'CUSTOMIZED_LEGAL' &&
      !order?.paidAt &&
      (!agreement.customizedDetails?.quotationAmount ||
        !agreement.customizedDetails.quotationPublishedAt)
    )
      return { awaitingQuotation: true, totalAmount: null, courierCharge: null, stampPaper: null };
    if (order && (order.paidAt || order.payments.length)) {
      if (
        delivery &&
        ((delivery.deliveryRegion !== storedDeliveryRegion(order.deliveryRegion) &&
          !!order.deliveryRegion) ||
          (delivery.deliveryPincode !== undefined &&
            delivery.deliveryPincode !== order.deliveryPincode) ||
          (delivery.deliveryCity !== undefined && delivery.deliveryCity !== order.deliveryCity) ||
          (delivery.deliveryState !== undefined && delivery.deliveryState !== order.deliveryState))
      )
        throw new AppError(
          'A payment attempt has locked the delivery address. Resume the saved checkout or contact support.',
          409,
          'PAYMENT_SNAPSHOT_LOCKED',
        );
      return {
        currency: 'INR',
        originalAmount:
          (order.pricingSnapshot as Prisma.JsonObject | null)?.originalAmount ??
          order.totalAmount.toFixed(2),
        agentCodeDiscount:
          (order.pricingSnapshot as Prisma.JsonObject | null)?.agentCodeDiscount ?? '0.00',
        serviceFee: order.baseAmount.toFixed(2),
        stampPaperCost: order.stampPaperCost.toFixed(2),
        agreementAmount: order.baseAmount.plus(order.stampPaperCost).toFixed(2),
        totalAmount: order.totalAmount.toFixed(2),
        courierCharge: order.courierCharge?.toFixed(2) ?? null,
        deliveryRegion: storedDeliveryRegion(order.deliveryRegion),
        reviewToken: `order:${order.id}`,
        frozen: true,
        stampPaper: order.stampPaperValue
          ? {
              id: order.stampPaperOptionId,
              code: agreement.stampPaperOption?.code,
              label: order.stampPaperLabel,
              stampValue: order.stampPaperValue,
            }
          : null,
      };
    }
    try {
      const { raw: _raw, ...quote } = await pricingService.quote(
        agreement.agreementTypeId,
        agreement.agreementType.code === 'CUSTOMIZED_LEGAL' ? null : agreement.stampPaperOptionId,
        agreementId,
        delivery,
        prisma,
        agreement.broker,
      );
      void _raw;
      return quote;
    } catch (error) {
      if (error instanceof AppError && error.code === 'SHOP_LEASE_PRICING_PENDING')
        return { awaitingShopLeaseApproval: true, totalAmount: null, courierCharge: null, stampPaper: null };
      if (error instanceof AppError && error.code === 'QUOTATION_REQUIRED')
        return {
          awaitingQuotation: true,
          totalAmount: null,
          courierCharge: null,
          stampPaper: null,
        };
      throw error;
    }
  }

  async applyReferralCode(agreementId: string, customerId: string, agentCode: string) {
    const agreement = await agreementLifecycle.loadOwned(agreementId, customerId);
    this.assertCheckoutOpen(agreement);
    if (
      agreement.order &&
      (await prisma.payment.count({
        where: { orderId: agreement.order.id, razorpayOrderId: { not: null } },
      }))
    )
      throw new AppError(
        'An existing payment attempt has locked checkout details. Resume payment or contact support.',
        409,
        'PAYMENT_SNAPSHOT_LOCKED',
      );

    const broker = await prisma.broker.findFirst({
      where: { agentCode: { equals: agentCode.trim(), mode: 'insensitive' } },
    });
    if (!broker || !broker.isActive) {
      await this.saveSelection(agreementId, customerId, { brokerId: null });
    }
    if (!broker) {
      throw new AppError('Invalid agent code', 400, 'INVALID_AGENT_CODE');
    }
    if (!broker.isActive) {
      throw new AppError('This agent code is no longer active', 400, 'INACTIVE_AGENT_CODE');
    }

    await this.saveSelection(agreementId, customerId, { brokerId: broker.id });
    await activityLog.record({
      actorType: 'CUSTOMER',
      actorId: customerId,
      action: 'REFERRAL_CODE_APPLIED',
      entityType: 'AGREEMENT',
      entityId: agreementId,
      metadata: { brokerId: broker.id, agentCode: broker.agentCode },
    });
    return { agentCode: broker.agentCode, brokerName: broker.name };
  }

  async removeReferralCode(agreementId: string, customerId: string): Promise<void> {
    const agreement = await agreementLifecycle.loadOwned(agreementId, customerId);
    this.assertCheckoutOpen(agreement);
    if (
      agreement.order &&
      (await prisma.payment.count({
        where: { orderId: agreement.order.id, razorpayOrderId: { not: null } },
      }))
    )
      throw new AppError(
        'An existing payment attempt has locked checkout details. Resume payment or contact support.',
        409,
        'PAYMENT_SNAPSHOT_LOCKED',
      );
    if (!agreement.brokerId) {
      throw new NotFoundError('No referral code is applied to this agreement');
    }
    await this.saveSelection(agreementId, customerId, { brokerId: null });
    await activityLog.record({
      actorType: 'CUSTOMER',
      actorId: customerId,
      action: 'REFERRAL_CODE_REMOVED',
      entityType: 'AGREEMENT',
      entityId: agreementId,
    });
  }
}

export const checkoutService = new CheckoutService();
