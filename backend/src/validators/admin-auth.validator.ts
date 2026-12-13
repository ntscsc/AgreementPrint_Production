/**
 * Admin Authentication Validators
 * Zod schemas for validating admin authentication requests
 */

import { z } from 'zod';

export const adminLoginSchema = z.object({
  body: z.object({
    email: z
      .string()
      .trim()
      .min(1, 'Email is required')
      .email('Invalid email format')
      .max(255, 'Email must not exceed 255 characters'),
    password: z
      .string()
      .min(1, 'Password is required')
      .min(8, 'Password must be at least 8 characters')
      .max(128, 'Password must not exceed 128 characters'),
  }),
});

export const adminRefreshTokenSchema = z.object({
  body: z.object({
    refreshToken: z
      .string()
      .min(1, 'Refresh token is required')
      .regex(/^[a-f0-9]{64}$/, 'Invalid refresh token format'),
  }),
});

export const adminLogoutSchema = z.object({
  body: z.object({
    refreshToken: z
      .string()
      .min(1, 'Refresh token is required')
      .regex(/^[a-f0-9]{64}$/, 'Invalid refresh token format'),
  }),
});

export type AdminLoginInput = z.infer<typeof adminLoginSchema>['body'];
export type AdminRefreshTokenInput = z.infer<typeof adminRefreshTokenSchema>['body'];
export type AdminLogoutInput = z.infer<typeof adminLogoutSchema>['body'];
