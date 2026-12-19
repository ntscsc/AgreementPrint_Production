/**
 * House Rental Agreement Validators
 * Zod schemas for validating house rental agreement requests
 */

import { z } from 'zod';
import { collectionFields } from './collection-fields';
import { uuidSchema, agreementMoneySchema } from './common.validator';

/**
 * Create house rental agreement schema (all fields optional for draft)
 */
export const createHouseRentalSchema = z.object({
  body: z
    .object({
      ...collectionFields,
      propertyAddress: z.string().max(500).optional(),
      propertyType: z
        .string()
        .max(100)
        .optional()
        .refine((val) => !val || ['apartment', 'house', 'villa', 'flat'].includes(val), {
          message: 'Property type must be one of: apartment, house, villa, flat',
        }),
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
 * Update house rental agreement schema (partial update)
 */
export const updateHouseRentalSchema = z.object({
  params: z.object({
    agreementId: uuidSchema,
  }),
  body: z
    .object({
      ...collectionFields,
      propertyAddress: z.string().max(500).optional(),
      propertyType: z
        .string()
        .max(100)
        .optional()
        .refine((val) => !val || ['apartment', 'house', 'villa', 'flat'].includes(val), {
          message: 'Property type must be one of: apartment, house, villa, flat',
        }),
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
 * Get house rental agreement schema
 */
export const getHouseRentalSchema = z.object({
  params: z.object({
    agreementId: uuidSchema,
  }),
});

/**
 * Complete house rental agreement schema
 */
export const completeHouseRentalSchema = z.object({
  params: z.object({
    agreementId: uuidSchema,
  }),
});

export type CreateHouseRentalInput = z.infer<typeof createHouseRentalSchema>['body'];
export type UpdateHouseRentalInput = z.infer<typeof updateHouseRentalSchema>['body'];
