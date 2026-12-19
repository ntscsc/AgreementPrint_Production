import { Prisma } from '@prisma/client';
import { z } from 'zod';
import prisma from '../config/database';
import { AppError } from '../utils/AppError';

const paise = z.number().int().min(0).max(999999999);
const prices = z.object({ '100': paise.min(10000), '200': paise.min(20000) }).strict();
// Retain historical PIN fields for revision compatibility; checkout no longer reads them.
export const configurationSchema = z
  .object({
    standard: z.object({ HOUSE_RENTAL: prices, LEASE: prices, SHOP_RENTAL: prices, SHOP_LEASE: prices.optional() }).strict(),
    shopLeasePricingApproved: z.boolean().optional(),
    agentCodeDiscountPaise: paise.default(3000),
    withinCourierPaise: paise,
    outsideCourierPaise: paise,
    withinPincodes: z.array(z.string()).optional().default([]),
    outsidePincodes: z.array(z.string()).optional().default([]),
    regionSource: z.string().max(1000).optional().default(''),
  })
  .strict().refine((value) => !value.shopLeasePricingApproved || !!value.standard.SHOP_LEASE, {
    path: ['standard', 'SHOP_LEASE'], message: 'Enter both Shop Lease prices before approval.',
  });
export const deliveryRegions = ['CHENNAI', 'OTHER_DISTRICT'] as const;
export type DeliveryRegion = (typeof deliveryRegions)[number];
/** Only for displaying/resuming an existing locked snapshot, never PIN classification. */
export const storedDeliveryRegion = (value: string | null | undefined): DeliveryRegion | null =>
  value === 'CHENNAI' || value === 'WITHIN_CHENNAI'
    ? 'CHENNAI'
    : value === 'OTHER_DISTRICT' || value === 'OUTSIDE_CHENNAI'
      ? 'OTHER_DISTRICT'
      : null;
export type PricingConfiguration = z.infer<typeof configurationSchema>;
export const fromPaise = (amount: number): Prisma.Decimal => new Prisma.Decimal(amount).div(100);
export const normalizeAddressText = (text: string): string =>
  text.normalize('NFKC').trim().replace(/\s+/g, ' ');

export async function activePricing(db: Prisma.TransactionClient = prisma) {
  const revision = await db.pricingRevision.findFirst({ orderBy: { version: 'desc' } });
  if (!revision)
    throw new AppError('Pricing configuration is unavailable', 409, 'PRICING_NOT_CONFIGURED');
  return { ...revision, configuration: configurationSchema.parse(revision.configuration) };
}

export function classifyDelivery(
  config: PricingConfiguration,
  delivery: {
    deliveryRegion?: string;
    deliveryPincode?: string;
    deliveryCity?: string;
    deliveryState?: string;
  },
) {
  if (delivery.deliveryRegion !== 'CHENNAI' && delivery.deliveryRegion !== 'OTHER_DISTRICT')
    throw new AppError(
      'Select Chennai or Other District for the intended delivery location.',
      400,
      'DELIVERY_REGION_REQUIRED',
    );
  return {
    region: delivery.deliveryRegion,
    courierPaise:
      delivery.deliveryRegion === 'CHENNAI'
        ? config.withinCourierPaise
        : config.outsideCourierPaise,
  };
}

export async function savePricing(
  admin: { id: string; fullName: string },
  expectedVersion: number,
  configuration: z.input<typeof configurationSchema>,
) {
  return prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(73482021)`;
    const current = await activePricing(tx);
    if (current.version !== expectedVersion)
      throw new AppError(
        'Pricing was changed by another administrator. Reload and review before saving.',
        409,
        'PRICING_VERSION_CONFLICT',
      );
    const revision = await tx.pricingRevision.create({
      data: {
        configuration: configurationSchema.parse(configuration),
        adminId: admin.id,
        adminName: admin.fullName,
      },
    });
    await tx.activityLog.create({
      data: {
        actorType: 'ADMIN',
        actorId: admin.id,
        action: 'PRICING_UPDATED',
        entityType: 'PRICING',
        entityId: String(revision.version),
        metadata: { previousVersion: current.version, version: revision.version },
      },
    });
    return revision;
  });
}
