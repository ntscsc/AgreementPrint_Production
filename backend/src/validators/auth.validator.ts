/**
 * Authentication Validators
 * Zod schemas for validating authentication requests
 */

import { z } from 'zod';

export const requestOtpSchema = z.object({
  body: z.object({
    mobileNumber: z
      .string()
      .min(10, 'Mobile number must be at least 10 digits')
      .max(15, 'Mobile number must not exceed 15 digits')
      .regex(/^[+]?[0-9]+$/, 'Mobile number must contain only digits and +'),
    name: z
      .string()
      .min(2, 'Name must be at least 2 characters')
      .max(100, 'Name must not exceed 100 characters')
      .optional(),
  }),
});

export const verifyOtpSchema = z.object({
  body: z.object({
    mobileNumber: z
      .string()
      .min(10, 'Mobile number must be at least 10 digits')
      .max(15, 'Mobile number must not exceed 15 digits')
      .regex(/^[+]?[0-9]+$/, 'Mobile number must contain only digits and +'),
    otp: z
      .string()
      .length(6, 'OTP must be exactly 6 digits')
      .regex(/^[0-9]+$/, 'OTP must contain only digits'),
  }),
});

export const refreshTokenSchema = z.object({
  body: z.object({
    refreshToken: z
      .string()
      .min(1, 'Refresh token is required')
      .regex(/^[a-f0-9]{64}$/, 'Invalid refresh token format'),
  }),
});

export const logoutSchema = z.object({
  body: z.object({
    refreshToken: z
      .string()
      .min(1, 'Refresh token is required')
      .regex(/^[a-f0-9]{64}$/, 'Invalid refresh token format'),
  }),
});

export type RequestOtpInput = z.infer<typeof requestOtpSchema>['body'];
export type VerifyOtpInput = z.infer<typeof verifyOtpSchema>['body'];
export type RefreshTokenInput = z.infer<typeof refreshTokenSchema>['body'];
export type LogoutInput = z.infer<typeof logoutSchema>['body'];

// ASCII, case-insensitive usernames; bcrypt accepts at most 72 UTF-8 bytes.
const username = z
  .string()
  .trim()
  .toLowerCase()
  .min(3)
  .max(30)
  .regex(/^[a-z0-9_][a-z0-9_.-]*$/, 'Use letters, numbers, underscores, dots or hyphens');
const password = z
  .string()
  .min(8, 'Password must be at least 8 characters')
  .refine(
    (value) => Buffer.byteLength(value, 'utf8') <= 72,
    'Password must not exceed 72 UTF-8 bytes',
  );
export const customerLoginSchema = z.object({ body: z.object({ username, password }) });
export const customerSignupSchema = z.object({
  body: z
    .object({
      username,
      password,
      confirmPassword: z.string(),
      fullName: z.string().trim().min(2).max(100),
    })
    .refine((data) => data.password === data.confirmPassword, {
      path: ['confirmPassword'],
      message: 'Passwords do not match',
    }),
});
