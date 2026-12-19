/**
 * Lease Agreement Validators
 * Zod schemas for validating lease agreement requests
 */

import { z } from 'zod';
import { collectionFields } from './collection-fields';
import { uuidSchema, agreementMoneySchema } from './common.validator';

/**
 * Create lease agreement schema (all fields optional for draft)
 */
export const createLeaseSchema = z.object({
  body: z
    .object({
      ...collectionFields,
      propertyAddress: z.string().max(500).optional(),
      propertyType: z.string().max(100).optional(),
      lessorName: z.string().max(200).optional(),
      lessorContact: z.string().max(20).optional(),
      lesseeName: z.string().max(200).optional(),
      lesseeContact: z.string().max(20).optional(),
      leaseAmount: agreementMoneySchema.optional(),
      securityDeposit: agreementMoneySchema.optional(),
      leasePeriodYears: z.number().int().positive().optional(),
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
 * Update lease agreement schema (partial update)
 */
export const updateLeaseSchema = z.object({
  params: z.object({
    agreementId: uuidSchema,
  }),
  body: z
    .object({
      ...collectionFields,
      propertyAddress: z.string().max(500).optional(),
      propertyType: z.string().max(100).optional(),
      lessorName: z.string().max(200).optional(),
      lessorContact: z.string().max(20).optional(),
      lesseeName: z.string().max(200).optional(),
      lesseeContact: z.string().max(20).optional(),
      leaseAmount: agreementMoneySchema.optional(),
      securityDeposit: agreementMoneySchema.optional(),
      leasePeriodYears: z.number().int().positive().optional(),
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
 * Get lease agreement schema
 */
export const getLeaseSchema = z.object({
  params: z.object({
    agreementId: uuidSchema,
  }),
});

/**
 * Complete lease agreement schema
 */
export const completeLeaseSchema = z.object({
  params: z.object({
    agreementId: uuidSchema,
  }),
});

export type CreateLeaseInput = z.infer<typeof createLeaseSchema>['body'];
export type UpdateLeaseInput = z.infer<typeof updateLeaseSchema>['body'];
