import { z } from 'zod';
import { uuidSchema } from './common.validator';
import { isSafeTrackingUrl } from '../utils/tracking-url';

export const commissionMonth = z.string().regex(/^(?:20\d{2})-(?:0[1-9]|1[0-2])$/, 'Use YYYY-MM');
export const monthlyCommissionListSchema = z.object({
  query: z
    .object({
      month: commissionMonth,
      search: z.string().trim().max(100).optional(),
      status: z.enum(['UNPAID', 'PARTIALLY_PAID', 'PAID', 'NO_COMMISSION']).optional(),
      page: z.string().regex(/^\d+$/).optional(),
      limit: z.string().regex(/^\d+$/).optional(),
    })
    .strict(),
});
export const monthlyCommissionDetailSchema = z.object({
  params: z.object({ brokerId: uuidSchema }),
  query: z.object({ month: commissionMonth }).strict(),
});
export const monthlyCommissionSettleSchema = z.object({
  params: z.object({ brokerId: uuidSchema }),
  body: z
    .object({
      month: commissionMonth,
      reviewToken: z.string().regex(/^[a-f0-9]{64}$/),
      paymentReference: z.string().trim().max(200).optional(),
    })
    .strict(),
});
export const updateTrackingUrlSchema = z.object({
  params: z.object({ orderId: uuidSchema }),
  body: z
    .object({
      trackingUrl: z.union([
        z
          .string()
          .refine(isSafeTrackingUrl, 'Please enter a valid HTTPS tracking URL.')
          .transform((value) => value.trim()),
        z.null(),
      ]),
    })
    .strict(),
});
