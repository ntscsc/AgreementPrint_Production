/**
 * Shop Rental Agreement Validators
 * Zod schemas for validating shop rental agreement requests
 */

import { z } from 'zod';
import { collectionFields } from './collection-fields';
import { uuidSchema, agreementMoneySchema } from './common.validator';

/**
 * Create shop rental agreement schema (all fields optional for draft)
 */
export const createShopRentalSchema = z.object({
  body: z
    .object({
      ...collectionFields,
      shopAddress: z.string().max(500).optional(),
      shopArea: z.string().max(100).optional(),
      landlordName: z.string().max(200).optional(),
      landlordContact: z.string().max(20).optional(),
      tenantName: z.string().max(200).optional(),
      tenantContact: z.string().max(20).optional(),
      monthlyRent: agreementMoneySchema.optional(),
      securityDeposit: agreementMoneySchema.optional(),
      leasePeriodMonths: z.number().int().positive().max(2147483647).nullable().optional(),
      startDate: z
        .string()
        .datetime()
        .or(z.date())
        .transform((val) => (typeof val === 'string' ? new Date(val) : val))
        .nullable()
        .optional(),
      endDate: z
        .string()
        .datetime()
        .or(z.date())
        .transform((val) => (typeof val === 'string' ? new Date(val) : val))
        .nullable()
        .optional(),
      additionalTerms: z.record(z.string(), z.any()).optional(),
    })
    .strict(),
});

/**
 * Update shop rental agreement schema (partial update)
 */
export const updateShopRentalSchema = z.object({
  params: z.object({
    agreementId: uuidSchema,
  }),
  body: z
    .object({
      ...collectionFields,
      shopAddress: z.string().max(500).optional(),
      shopArea: z.string().max(100).optional(),
      landlordName: z.string().max(200).optional(),
      landlordContact: z.string().max(20).optional(),
      tenantName: z.string().max(200).optional(),
      tenantContact: z.string().max(20).optional(),
      monthlyRent: agreementMoneySchema.optional(),
      securityDeposit: agreementMoneySchema.optional(),
      leasePeriodMonths: z.number().int().positive().max(2147483647).nullable().optional(),
      startDate: z
        .string()
        .datetime()
        .or(z.date())
        .transform((val) => (typeof val === 'string' ? new Date(val) : val))
        .nullable()
        .optional(),
      endDate: z
        .string()
        .datetime()
        .or(z.date())
        .transform((val) => (typeof val === 'string' ? new Date(val) : val))
        .nullable()
        .optional(),
      additionalTerms: z.record(z.string(), z.any()).optional(),
    })
    .strict()
    .refine((data) => Object.keys(data).length > 0, {
      message: 'At least one field must be provided for update',
    }),
});

/**
 * Get shop rental agreement schema
 */
export const getShopRentalSchema = z.object({
  params: z.object({
    agreementId: uuidSchema,
  }),
});

/**
 * Complete shop rental agreement schema
 */
export const completeShopRentalSchema = z.object({
  params: z.object({
    agreementId: uuidSchema,
  }),
});

export type CreateShopRentalInput = z.infer<typeof createShopRentalSchema>['body'];
export type UpdateShopRentalInput = z.infer<typeof updateShopRentalSchema>['body'];
