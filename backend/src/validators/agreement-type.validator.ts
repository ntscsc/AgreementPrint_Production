/**
 * Agreement Type Validators
 * Zod schemas for validating agreement type requests
 */

import { z } from 'zod';
import { uuidSchema } from './common.validator';

/**
 * Create agreement type schema
 */
export const createAgreementTypeSchema = z.object({
  body: z
    .object({
      name: z
        .string()
        .min(3, 'Name must be at least 3 characters')
        .max(100, 'Name must not exceed 100 characters'),
      code: z
        .string()
        .min(2, 'Code must be at least 2 characters')
        .max(50, 'Code must not exceed 50 characters')
        .regex(/^[A-Z_]+$/, 'Code must be uppercase letters and underscores only'),
      description: z.string().max(500, 'Description must not exceed 500 characters').optional(),
      displayOrder: z.number().int().min(0).optional(),
      isActive: z.boolean().optional(),
      serviceFee: z.number().nonnegative().max(1000000).multipleOf(0.01).optional(),
    })
    .strict(),
});

/**
 * Update agreement type schema
 */
export const updateAgreementTypeSchema = z.object({
  params: z.object({
    id: uuidSchema,
  }),
  body: z
    .object({
      name: z
        .string()
        .min(3, 'Name must be at least 3 characters')
        .max(100, 'Name must not exceed 100 characters')
        .optional(),
      description: z
        .string()
        .max(500, 'Description must not exceed 500 characters')
        .optional()
        .or(z.literal('')), // Allow empty string to clear description
      displayOrder: z.number().int().min(0).optional(),
      isActive: z.boolean().optional(),
      serviceFee: z.number().nonnegative().max(1000000).multipleOf(0.01).optional(),
    })
    .strict()
    .refine((data) => Object.keys(data).length > 0, {
      message: 'At least one field must be provided for update',
    }),
});

/**
 * Get agreement type by ID schema
 */
export const getAgreementTypeSchema = z.object({
  params: z.object({
    id: uuidSchema,
  }),
});

/**
 * Delete agreement type schema
 */
export const deleteAgreementTypeSchema = z.object({
  params: z.object({
    id: uuidSchema,
  }),
});

export type CreateAgreementTypeInput = z.infer<typeof createAgreementTypeSchema>['body'];
export type UpdateAgreementTypeInput = z.infer<typeof updateAgreementTypeSchema>['body'];
