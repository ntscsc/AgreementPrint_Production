/**
 * Validators for admin operational APIs.
 */

import { z } from 'zod';
import { ActorType, CommissionStatus, OrderStatus, PaymentStatus } from '@prisma/client';
import { uuidSchema } from './common.validator';

const pageQuery = {
  page: z.string().regex(/^\d+$/).optional(),
  limit: z.string().regex(/^\d+$/).optional(),
};
const search = z.string().trim().max(100).optional();
const boolString = z.enum(['true', 'false']).optional();
const idParams = z.object({ params: z.object({ id: uuidSchema }) });

export const adminIdParams = idParams;
export const adminOrderIdParams = z.object({ params: z.object({ orderId: uuidSchema }) });
export const adminDocumentIdParams = z.object({ params: z.object({ documentId: uuidSchema }) });

export const adminListOrdersSchema = z.object({
  query: z
    .object({
      ...pageQuery,
      status: z.nativeEnum(OrderStatus).optional(),
      search,
      brokerId: uuidSchema.optional(),
      customerId: uuidSchema.optional(),
      from: z.string().datetime().optional(),
      to: z.string().datetime().optional(),
    })
    .strict(),
});

export const adminUpdateOrderStatusSchema = z.object({
  params: z.object({ orderId: uuidSchema }),
  body: z
    .object({
      status: z.nativeEnum(OrderStatus),
      note: z.string().trim().max(500).optional(),
      courierName: z.string().trim().max(100).optional(),
      trackingNumber: z.string().trim().max(100).optional(),
    })
    .strict(),
});

export const adminListCustomersSchema = z.object({
  query: z.object({ ...pageQuery, search, isActive: boolString }).strict(),
});

export const adminSetActiveSchema = z.object({
  params: z.object({ id: uuidSchema }),
  body: z.object({ isActive: z.boolean() }).strict(),
});

const brokerFields = {
  name: z.string().trim().min(2).max(200),
  mobile: z.string().trim().min(10).max(15),
  email: z.string().trim().email().max(200).nullable().optional(),
  agentCode: z
    .string()
    .trim()
    .min(2)
    .max(30)
    .regex(/^[A-Za-z0-9_-]+$/, 'Agent code may contain letters, digits, _ and -'),
  commissionRate: z.number().min(0).max(100).multipleOf(0.01).optional(),
  isActive: z.boolean().optional(),
};

export const adminCreateBrokerSchema = z.object({ body: z.object(brokerFields).strict() });

export const adminUpdateBrokerSchema = z.object({
  params: z.object({ id: uuidSchema }),
  body: z
    .object({
      name: brokerFields.name.optional(),
      mobile: brokerFields.mobile.optional(),
      email: brokerFields.email,
      agentCode: brokerFields.agentCode.optional(),
      commissionRate: brokerFields.commissionRate,
      isActive: brokerFields.isActive,
    })
    .strict()
    .refine((d) => Object.keys(d).length > 0, {
      message: 'At least one field must be provided for update',
    }),
});

export const adminListBrokersSchema = z.object({
  query: z.object({ ...pageQuery, search, isActive: boolString }).strict(),
});

export const adminPagedIdSchema = z.object({
  params: z.object({ id: uuidSchema }),
  query: z.object(pageQuery).strict(),
});

export const adminListCommissionsSchema = z.object({
  query: z
    .object({
      ...pageQuery,
      status: z.nativeEnum(CommissionStatus).optional(),
      brokerId: uuidSchema.optional(),
    })
    .strict(),
});

export const adminUpdateCommissionStatusSchema = z.object({
  params: z.object({ id: uuidSchema }),
  body: z
    .object({
      status: z.enum(['APPROVED', 'PAID', 'CANCELLED']),
      paymentReference: z.string().trim().max(200).optional(),
      notes: z.string().trim().max(1000).optional(),
    })
    .strict(),
});

export const adminListPaymentsSchema = z.object({
  query: z
    .object({
      ...pageQuery,
      status: z.nativeEnum(PaymentStatus).optional(),
      search,
      orderId: uuidSchema.optional(),
    })
    .strict(),
});

const stampFields = {
  code: z
    .string()
    .trim()
    .min(2)
    .max(50)
    .regex(/^[A-Z0-9_]+$/, 'Code must be uppercase letters, digits and underscores'),
  label: z.string().trim().min(2).max(100),
  stampValue: z.number().int().positive().max(100000),
  price: z.number().nonnegative().max(1000000).multipleOf(0.01),
  applicableAgreementTypes: z
    .array(z.enum(['HOUSE_RENTAL', 'LEASE', 'SHOP_RENTAL', 'CUSTOMIZED_LEGAL']))
    .max(4)
    .optional(),
  isActive: z.boolean().optional(),
};

export const adminCreateStampOptionSchema = z.object({ body: z.object(stampFields).strict() });

export const adminUpdateStampOptionSchema = z.object({
  params: z.object({ id: uuidSchema }),
  body: z
    .object({
      label: stampFields.label.optional(),
      price: stampFields.price.optional(),
      applicableAgreementTypes: stampFields.applicableAgreementTypes,
      isActive: stampFields.isActive,
    })
    .strict()
    .refine((d) => Object.keys(d).length > 0, {
      message: 'At least one field must be provided for update',
    }),
});

export const adminListActivitySchema = z.object({
  query: z
    .object({
      ...pageQuery,
      entityType: z.string().trim().max(50).optional(),
      entityId: uuidSchema.optional(),
      action: z.string().trim().max(100).optional(),
      actorType: z.nativeEnum(ActorType).optional(),
    })
    .strict(),
});
