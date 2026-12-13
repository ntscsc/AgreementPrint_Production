/**
 * Validators for agreements (generic), checkout, orders, payments, documents, notifications.
 */

import { z } from 'zod';
import { AgreementStatus, OrderStatus } from '@prisma/client';
import { uuidSchema } from './common.validator';
import { deliveryDetailsSchema } from './delivery.validator';

const pageQuery = {
  page: z.string().regex(/^\d+$/).optional(),
  limit: z.string().regex(/^\d+$/).optional(),
};

export const agreementIdParams = z.object({ params: z.object({ agreementId: uuidSchema }) });
export const orderIdParams = z.object({ params: z.object({ orderId: uuidSchema }) });
export const documentIdParams = z.object({ params: z.object({ documentId: uuidSchema }) });
export const notificationIdParams = z.object({ params: z.object({ notificationId: uuidSchema }) });

export const listAgreementsSchema = z.object({
  query: z
    .object({
      ...pageQuery,
      status: z.nativeEnum(AgreementStatus).optional(),
      type: z.enum(['HOUSE_RENTAL', 'LEASE', 'SHOP_RENTAL', 'CUSTOMIZED_LEGAL']).optional(),
    })
    .strict(),
});

export const listQuerySchema = z.object({ query: z.object(pageQuery).strict() });

export const listOrdersSchema = z.object({
  query: z.object({ ...pageQuery, status: z.nativeEnum(OrderStatus).optional() }).strict(),
});

export const stampPaperOptionsQuerySchema = z.object({
  query: z
    .object({
      agreementType: z
        .enum(['HOUSE_RENTAL', 'LEASE', 'SHOP_RENTAL', 'CUSTOMIZED_LEGAL'])
        .optional(),
    })
    .strict(),
});

export const selectStampPaperSchema = z.object({
  params: z.object({ agreementId: uuidSchema }),
  body: z.object({ optionCode: z.string().trim().min(1).max(50) }).strict(),
});

export const applyReferralSchema = z.object({
  params: z.object({ agreementId: uuidSchema }),
  body: z
    .object({
      agentCode: z
        .string()
        .trim()
        .min(2)
        .max(30)
        .regex(/^[A-Za-z0-9_-]+$/, 'Invalid agent code format'),
    })
    .strict(),
});

export const createOrderSchema = z.object({
  body: z
    .object({
      agreementId: uuidSchema,
      ...deliveryDetailsSchema.shape,
      reviewToken: z.string().min(1).max(300),
    })
    .strict(),
});

export const initiatePaymentSchema = z.object({
  body: z.object({ orderId: uuidSchema }).strict(),
});

export const verifyPaymentSchema = z.object({
  body: z
    .object({
      razorpayOrderId: z.string().trim().min(1).max(100),
      razorpayPaymentId: z.string().trim().min(1).max(100),
      razorpaySignature: z
        .string()
        .trim()
        .regex(/^[a-f0-9]{64}$/, 'Invalid signature format'),
    })
    .strict(),
});

export const paymentFailureSchema = z.object({
  body: z
    .object({
      razorpayOrderId: z.string().trim().min(1).max(100),
      code: z.string().trim().max(100).optional(),
      description: z.string().trim().max(500).optional(),
    })
    .strict(),
});

export const googleCallbackSchema = z.object({
  query: z
    .object({
      code: z.string().min(1).max(2000).optional(),
      state: z.string().min(1).max(2000).optional(),
      error: z.string().max(200).optional(),
      error_description: z.string().max(2000).optional(),
      error_uri: z.string().url().max(2000).optional(),
      iss: z.enum(['https://accounts.google.com', 'accounts.google.com']).optional(),
      scope: z.string().max(1000).optional(),
      authuser: z.string().max(10).optional(),
      prompt: z.string().max(100).optional(),
      hd: z.string().max(200).optional(),
    })
    .strict(),
});
