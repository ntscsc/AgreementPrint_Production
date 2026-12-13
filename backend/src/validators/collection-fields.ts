import { z } from 'zod';
export const collectionFields = {
  executionPlace: z.string().trim().max(200).nullable().optional(),
  executionDate: z
    .string()
    .datetime()
    .transform((value) => new Date(value))
    .nullable()
    .optional(),
  ownerRelationship: z.enum(['SON_OF', 'DAUGHTER_OF', 'SPOUSE_OF']).nullable().optional(),
  tenantRelationship: z.enum(['SON_OF', 'DAUGHTER_OF', 'SPOUSE_OF']).nullable().optional(),
  ownerAge: z.number().int().min(1).max(150).nullable().optional(),
  tenantAge: z.number().int().min(1).max(150).nullable().optional(),
  shopName: z.string().trim().max(200).nullable().optional(),
  agreementLanguage: z.enum(['ENGLISH', 'TAMIL']).nullable().optional(),
  premisesUsage: z.string().max(500).nullable().optional(),
  doorNumber: z.string().max(500).nullable().optional(),
  street: z.string().max(500).nullable().optional(),
  locality: z.string().max(500).nullable().optional(),
  city: z.string().max(500).nullable().optional(),
  district: z.string().max(500).nullable().optional(),
  state: z.string().max(500).nullable().optional(),
  pincode: z
    .string()
    .regex(/^[1-9][0-9]{5}$/)
    .or(z.literal(''))
    .nullable()
    .optional(),
  ownerParentName: z.string().max(500).nullable().optional(),
  ownerAddress: z.string().max(500).nullable().optional(),
  ownerEmail: z.string().email().or(z.literal('')).nullable().optional(),
  tenantParentName: z.string().max(500).nullable().optional(),
  tenantAddress: z.string().max(500).nullable().optional(),
  tenantEmail: z.string().email().or(z.literal('')).nullable().optional(),
  rentDueDay: z.number().int().min(1).max(31).nullable().optional(),
  durationMonths: z.number().int().positive().nullable().optional(),
  electricityResponsibility: z.enum(['OWNER', 'TENANT']).nullable().optional(),
  electricityDepositResponsibility: z.enum(['OWNER', 'TENANT']).nullable().optional(),
  propertyTaxResponsibility: z.enum(['OWNER', 'TENANT']).nullable().optional(),
  noticePeriodMonths: z.number().int().positive().nullable().optional(),
  renewal: z.string().max(500).nullable().optional(),
  permittedUse: z.string().max(500).nullable().optional(),
  witness1Name: z.string().max(500).nullable().optional(),
  witness1Address: z.string().max(500).nullable().optional(),
  witness2Name: z.string().max(500).nullable().optional(),
  witness2Address: z.string().max(500).nullable().optional(),
  reviewConfirmed: z.boolean().nullable().optional(),
};
