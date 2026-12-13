/**
 * Agreement Template Validators
 * Zod schemas for validating agreement template requests
 */

import { z } from 'zod';
import { uuidSchema } from './common.validator';

/**
 * Create agreement template schema
 */
export const createAgreementTemplateSchema = z.object({
  params: z.object({
    agreementTypeId: uuidSchema,
  }),
  body: z
    .object({
      name: z
        .string()
        .min(3, 'Name must be at least 3 characters')
        .max(100, 'Name must not exceed 100 characters'),
      version: z.string().regex(/^\d+\.\d+$/, 'Version must be in format X.Y (e.g., 1.0, 1.1)'),
      description: z.string().max(500, 'Description must not exceed 500 characters').optional(),
      isActive: z.boolean().optional(),
      isDefault: z.boolean().optional(),
      content: z
        .string()
        .min(1)
        .max(100000, 'Content must not exceed 100000 characters')
        .optional(),
    })
    .strict(),
});

/**
 * Update agreement template schema
 */
export const updateAgreementTemplateSchema = z.object({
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
      isActive: z.boolean().optional(),
      isDefault: z.boolean().optional(),
      content: z
        .string()
        .min(1)
        .max(100000, 'Content must not exceed 100000 characters')
        .optional(),
    })
    .strict()
    .refine((data) => Object.keys(data).length > 0, {
      message: 'At least one field must be provided for update',
    }),
});

/**
 * Get templates by agreement type schema
 */
export const getTemplatesByAgreementTypeSchema = z.object({
  params: z.object({
    agreementTypeId: uuidSchema,
  }),
});

/**
 * Get template by ID schema
 */
export const getTemplateSchema = z.object({
  params: z.object({
    id: uuidSchema,
  }),
});

/**
 * Delete template schema
 */
export const deleteTemplateSchema = z.object({
  params: z.object({
    id: uuidSchema,
  }),
});

export type CreateAgreementTemplateInput = z.infer<typeof createAgreementTemplateSchema>['body'];
export type UpdateAgreementTemplateInput = z.infer<typeof updateAgreementTemplateSchema>['body'];
