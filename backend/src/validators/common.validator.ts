import { z } from 'zod';

/**
 * Common validation schemas
 * These can be reused across different validators
 */

// UUID validation
export const uuidSchema = z.string().uuid('Invalid UUID format');

// Matches PostgreSQL DECIMAL(10,2), preventing overflow and silent rounding.
export const agreementMoneySchema = z
  .number()
  .finite()
  .nonnegative()
  .max(99999999.99)
  .multipleOf(0.01);

// Email validation
export const emailSchema = z.string().email('Invalid email format');

// Mobile number validation (Indian format)
export const mobileSchema = z
  .string()
  .regex(/^[6-9]\d{9}$/, 'Invalid mobile number format')
  .length(10, 'Mobile number must be 10 digits');

// Password validation
export const passwordSchema = z
  .string()
  .min(8, 'Password must be at least 8 characters')
  .regex(/[A-Z]/, 'Password must contain at least one uppercase letter')
  .regex(/[a-z]/, 'Password must contain at least one lowercase letter')
  .regex(/[0-9]/, 'Password must contain at least one number');

// Pagination schemas
export const paginationSchema = z.object({
  page: z.string().optional().default('1').transform(Number),
  limit: z.string().optional().default('10').transform(Number),
});

// Date range schema
export const dateRangeSchema = z.object({
  startDate: z.string().datetime().optional(),
  endDate: z.string().datetime().optional(),
});
