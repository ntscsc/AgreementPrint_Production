import { z } from 'zod';
import { agreementMoneySchema } from './common.validator';

export const isValidAgreementText = (value: string): boolean =>
  !Array.from(value).some((char) => {
    const code = char.codePointAt(0)!;
    return (code < 32 && ![9, 10, 13].includes(code)) ||
      (code >= 0xd800 && code <= 0xdfff) || code === 0xfffe || code === 0xffff;
  });

export const wordParticularsSchema = z.object({
    ownerCity: z.string().trim().max(100).optional(),
    ownerState: z.string().trim().max(100).optional(),
    ownerPincode: z
      .string()
      .regex(/^(?:[1-9]\d{5})?$/)
      .optional(),
    tenantCity: z.string().trim().max(100).optional(),
    tenantState: z.string().trim().max(100).optional(),
    tenantPincode: z
      .string()
      .regex(/^(?:[1-9]\d{5})?$/)
      .optional(),
    propertyRecipient: z.string().trim().max(200).optional(),
    propertyMobile: z
      .string()
      .regex(/^(?:\+?(?:91)?[6-9]\d{9})?$/)
      .optional(),
    ownerTitle: z.enum(['Mr', 'Mrs', 'Ms']).nullable().optional(),
    tenantTitle: z.enum(['Mr', 'Mrs', 'Ms']).nullable().optional(),
    annualIncrease: z.number().min(0).max(100).multipleOf(0.01).nullable().optional(),
  paintingDeduction: agreementMoneySchema.nullable().optional(),
  customRules: z.array(
    z.string().trim().max(3000).refine(isValidAgreementText, 'Use valid text in custom rules'),
      )
      .max(12)
      .transform((rules) => rules.filter(Boolean))
      .refine((rules) => new Set(rules).size === rules.length, 'Remove duplicate custom rules')
      .optional(),
}).strict();

export const collectionFields = {
  wordParticulars: wordParticularsSchema.optional(),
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
  ownerParentName: z.string().trim().max(500).nullable().optional(),
  ownerAddress: z.string().max(500).nullable().optional(),
  ownerEmail: z.string().email().or(z.literal('')).nullable().optional(),
  tenantParentName: z.string().trim().max(500).nullable().optional(),
  tenantAddress: z.string().max(500).nullable().optional(),
  tenantEmail: z.string().email().or(z.literal('')).nullable().optional(),
  rentDueDay: z.number().int().min(1).max(31).nullable().optional(),
  durationMonths: z.number().int().positive().max(2147483647).nullable().optional(),
  electricityResponsibility: z.enum(['OWNER', 'TENANT']).nullable().optional(),
  electricityDepositResponsibility: z.enum(['OWNER', 'TENANT']).nullable().optional(),
  propertyTaxResponsibility: z.enum(['OWNER', 'TENANT']).nullable().optional(),
  noticePeriodMonths: z.number().int().positive().max(2147483647).nullable().optional(),
  renewal: z.string().max(500).nullable().optional(),
  permittedUse: z.string().max(500).nullable().optional(),
  witness1Name: z.string().max(500).nullable().optional(),
  witness1Address: z.string().max(500).nullable().optional(),
  witness2Name: z.string().max(500).nullable().optional(),
  witness2Address: z.string().max(500).nullable().optional(),
  reviewConfirmed: z.boolean().nullable().optional(),
};
