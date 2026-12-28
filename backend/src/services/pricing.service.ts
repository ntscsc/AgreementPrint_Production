import { createHash } from 'crypto';
/** Authoritative versioned agreement and delivery pricing. All arithmetic uses Decimal. */

import { Prisma, StampPaperOption } from '@prisma/client';
import { approvedShopLeaseLanguages } from '../config/shop-lease';
import prisma from '../config/database';
import { activePricing, classifyDelivery, fromPaise } from './pricing-configuration.service';
import { AppError, NotFoundError } from '../utils/AppError';

export interface PriceQuote {
  currency: 'INR';
  originalAmount: string;
  agentCodeDiscount: string;
  agentCodeDiscountLimit: string;
  agreementAmount?: string;
  courierCharge?: string | null;
  deliveryRegion?: string | null;
  pricingVersion?: number;
  quotationVersion?: number;
  reviewToken?: string;
  awaitingQuotation?: boolean;
  serviceFee: string;
  stampPaperCost: string;
  totalAmount: string;
  stampPaper: {
    id: string;
    code: string;
    label: string;
    stampValue: number;
  } | null;
}

export const isOptionApplicable = (option: StampPaperOption, agreementTypeCode: string): boolean =>
  option.applicableAgreementTypes.length === 0 ||
  option.applicableAgreementTypes.includes(agreementTypeCode);

export class PricingService {
  async listOptionsForType(agreementTypeCode?: string): Promise<StampPaperOption[]> {
    if (agreementTypeCode === 'CUSTOMIZED_LEGAL') return [];
    const options = await prisma.stampPaperOption.findMany({
      where: { isActive: true },
      orderBy: { stampValue: 'asc' },
    });
    return options.filter(
      (o) =>
        [100, 200].includes(o.stampValue) &&
        (!agreementTypeCode || isOptionApplicable(o, agreementTypeCode)),
    );
  }

  /** Resolve a selectable stamp paper option for an agreement type. */
  async resolveOption(
    optionCodeOrId: string,
    agreementTypeCode: string,
  ): Promise<StampPaperOption> {
    const option = await prisma.stampPaperOption.findFirst({
      where: { OR: [{ code: optionCodeOrId }, { id: optionCodeOrId }] },
    });
    if (!option || !option.isActive) {
      throw new NotFoundError('Stamp paper option not found');
    }
    if (!isOptionApplicable(option, agreementTypeCode)) {
      throw new AppError(
        'This stamp paper option is not applicable to this agreement type',
        400,
        'STAMP_PAPER_NOT_APPLICABLE',
      );
    }
    return option;
  }

  /** Server-side quote for an agreement (requires a stamp paper selection). */
  async quote(
    agreementTypeId: string,
    stampPaperOptionId: string | null,
    agreementId?: string,
    delivery?: {
      deliveryRegion?: string;
      deliveryPincode?: string;
      deliveryCity?: string;
      deliveryState?: string;
    },
    db: Prisma.TransactionClient = prisma,
    broker?: { isActive: boolean } | null,
  ): Promise<
    PriceQuote & {
      raw: {
        serviceFee: Prisma.Decimal;
        stampPaperCost: Prisma.Decimal;
        total: Prisma.Decimal;
        option: StampPaperOption | null;
      };
    }
  > {
    const type = await db.agreementType.findUnique({ where: { id: agreementTypeId } });
    if (!type) throw new NotFoundError('Agreement type not found');

    const customized = type.code === 'CUSTOMIZED_LEGAL';
    let option: StampPaperOption | null = null;
    if (stampPaperOptionId && !customized) {
      option = await db.stampPaperOption.findUnique({ where: { id: stampPaperOptionId } });
      if (!option || !option.isActive || !isOptionApplicable(option, type.code)) {
        throw new AppError(
          'The selected stamp paper option is no longer available. Please select again',
          409,
          'STAMP_PAPER_UNAVAILABLE',
        );
      }
    }

    const revision = await activePricing(db);
    if (type.code === 'SHOP_LEASE') {
      const details = agreementId
        ? await db.shopLeaseAgreementDetails.findUnique({ where: { agreementId }, select: { agreementLanguage: true } })
        : null;
      if (!type.isActive || !revision.configuration.shopLeasePricingApproved
        || !approvedShopLeaseLanguages().some((language) => language === details?.agreementLanguage))
        throw new AppError('Online ordering for this agreement is currently unavailable. Please contact our team for assistance.', 409, 'SHOP_LEASE_PRICING_PENDING');
    }
    const details =
      customized && agreementId
        ? await db.customizedAgreementDetails.findUnique({ where: { agreementId } })
        : null;
    if (
      customized &&
      (!details?.quotationAmount || details.quotationAmount.lte(0) || !details.quotationPublishedAt)
    ) {
      throw new AppError(
        'Awaiting confirmation and pricing from our team.',
        409,
        'QUOTATION_REQUIRED',
      );
    }
    const standard =
      revision.configuration.standard[type.code as keyof typeof revision.configuration.standard];
    if (!customized && !standard)
      throw new AppError(type.code === 'SHOP_LEASE' ? 'Online ordering for this agreement is currently unavailable. Please contact our team for assistance.' : 'Unsupported agreement pricing', 400, 'UNSUPPORTED_PRICING');
    const denomination = option?.stampValue as 100 | 200 | undefined;
    if (option && denomination !== 100 && denomination !== 200)
      throw new AppError('Unsupported stamp denomination', 400, 'UNSUPPORTED_STAMP');
    const agreementAmount = customized
      ? new Prisma.Decimal(details!.quotationAmount!)
      : denomination && standard
        ? fromPaise(standard[String(denomination) as '100' | '200'])
        : new Prisma.Decimal(0);
    const stampPaperCost =
      !customized && option ? new Prisma.Decimal(option.stampValue) : new Prisma.Decimal(0);
    const serviceFee = agreementAmount.minus(stampPaperCost);
    const region = delivery ? classifyDelivery(revision.configuration, delivery) : null;
    const courierCharge = region ? fromPaise(region.courierPaise) : new Prisma.Decimal(0);
    if (broker && !broker.isActive)
      throw new AppError(
        'The applied agent code is no longer active. Remove it or apply another code',
        400,
        'INACTIVE_AGENT_CODE',
      );
    const original = agreementAmount.plus(courierCharge);
    // No zero-payment flow: retain at least INR 1 for Razorpay.
    const discount = broker
      ? Prisma.Decimal.min(
          fromPaise(revision.configuration.agentCodeDiscountPaise),
          Prisma.Decimal.max(0, original.minus(1)),
        )
      : new Prisma.Decimal(0);
    const total = original.minus(discount);
    if (total.gt('9999999.99'))
      throw new AppError('Total exceeds supported payment amount', 400, 'INVALID_ORDER_AMOUNT');
    const quotationVersion = details?.quotationVersion ?? 0;
    // The agreement itself changes status between quote and checkout; the detail
    // rows remain stable on submission. Bind consent to their actual saved version.
    const structured =
      agreementId && !customized
        ? await db.agreement.findUnique({
            where: { id: agreementId },
            select: {
              houseRentalDetails: true,
              leaseDetails: true,
              shopRentalDetails: true,
              shopLeaseDetails: true,
            },
          })
        : null;
    const revisionHash = structured
      ? createHash('sha256').update(JSON.stringify(structured)).digest('hex')
      : '';
    const reviewToken =
      `${revision.version}:${quotationVersion}:${option?.id || 'none'}:${region?.region || 'pending'}:${total.toFixed(2)}:${broker ? revision.configuration.agentCodeDiscountPaise : 0}` +
      (revisionHash ? ':' + revisionHash : '');

    return {
      currency: 'INR',
      originalAmount: original.toFixed(2),
      agentCodeDiscount: discount.toFixed(2),
      agentCodeDiscountLimit: broker ? fromPaise(revision.configuration.agentCodeDiscountPaise).toFixed(2) : '0.00',
      agreementAmount: agreementAmount.toFixed(2),
      courierCharge: region ? courierCharge.toFixed(2) : null,
      deliveryRegion: region?.region ?? null,
      pricingVersion: revision.version,
      quotationVersion,
      reviewToken,
      serviceFee: serviceFee.toFixed(2),
      stampPaperCost: stampPaperCost.toFixed(2),
      totalAmount: total.toFixed(2),
      stampPaper: option
        ? { id: option.id, code: option.code, label: option.label, stampValue: option.stampValue }
        : null,
      raw: { serviceFee, stampPaperCost, total, option },
    };
  }
}

/** Convert a rupee Decimal to integer paise for the payment gateway. */
export const toPaise = (amount: Prisma.Decimal): number =>
  amount.mul(100).toDecimalPlaces(0).toNumber();

export const pricingService = new PricingService();
