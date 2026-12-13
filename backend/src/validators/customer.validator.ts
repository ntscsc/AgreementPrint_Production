/**
 * Customer Validators
 * Zod schemas for validating customer profile requests
 */

import { z } from 'zod';

export const updateProfileSchema = z.object({
  body: z
    .object({
      fullName: z
        .string()
        .min(2, 'Full name must be at least 2 characters')
        .max(100, 'Full name must not exceed 100 characters')
        .optional(),
      email: z
        .string()
        .email('Invalid email format')
        .max(255, 'Email must not exceed 255 characters')
        .optional()
        .or(z.literal('')), // Allow empty string to clear email
    })
    .strict() // Reject any additional fields
    .refine((data) => Object.keys(data).length > 0, {
      message: 'At least one field must be provided for update',
    }),
});

export type UpdateProfileInput = z.infer<typeof updateProfileSchema>['body'];
