/**
 * Customized Legal Agreement Validators
 * Zod schemas for validating customized legal agreement requests
 */

import { isValidMobileNumber, normalizeMobileNumber } from '../utils/mobile.util';
import { z } from 'zod';
import { uuidSchema } from './common.validator';

/**
 * Create customized legal agreement schema
 * Note: File validation is handled by multer middleware
 */
export const createCustomizedLegalSchema = z.object({
  body: z
    .object({
      description: z.string().max(1000).optional(),
      contactMobile: z
        .string()
        .trim()
        .max(20)
        .regex(/^\+?[0-9][0-9 ()-]*$/)
        .refine(isValidMobileNumber, 'Enter a valid Indian mobile number')
        .transform(normalizeMobileNumber)
        .optional(),
      contactEmail: z.union([z.string().trim().email().max(254), z.literal('')]).optional(),
    })
    .strict(),
});

/**
 * Update customized legal agreement schema
 * Note: File validation is handled by multer middleware
 */
export const updateCustomizedLegalSchema = z.object({
  params: z.object({
    agreementId: uuidSchema,
  }),
  body: z
    .object({
      description: z.string().max(1000).optional(),
      contactMobile: z
        .string()
        .trim()
        .max(20)
        .regex(/^\+?[0-9][0-9 ()-]*$/)
        .refine(isValidMobileNumber, 'Enter a valid Indian mobile number')
        .transform(normalizeMobileNumber)
        .optional(),
      contactEmail: z.union([z.string().trim().email().max(254), z.literal('')]).optional(),
    })
    .strict()
    .optional(),
});

/**
 * Get customized legal agreement schema
 */
export const getCustomizedLegalSchema = z.object({
  params: z.object({
    agreementId: uuidSchema,
  }),
});

/**
 * Complete customized legal agreement schema
 */
export const completeCustomizedLegalSchema = z.object({
  params: z.object({
    agreementId: uuidSchema,
  }),
});

/**
 * Get document schema
 */
export const getDocumentSchema = z.object({
  params: z.object({
    documentId: uuidSchema,
  }),
});

export type CreateCustomizedLegalInput = z.infer<typeof createCustomizedLegalSchema>['body'];
export type UpdateCustomizedLegalInput = z.infer<typeof updateCustomizedLegalSchema>['body'];
