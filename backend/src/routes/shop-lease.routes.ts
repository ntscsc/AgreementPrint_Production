import { Router } from 'express';
import type { ShopLeaseAgreementDetails } from '@prisma/client';
import { amountWords } from '../utils/agreement-number-words';
import { z } from 'zod';
import prisma from '../config/database';
import { assertShopLeaseLanguage, shopLeaseLanguages } from '../config/shop-lease';
import { requireCustomerAuth } from '../middleware/auth.middleware';
import { validate } from '../middleware/validate.middleware';
import { agreementLifecycle } from '../services/agreement-lifecycle.service';
import { toCustomerAgreement } from '../services/agreement.service';
import { shopLeaseEndDate } from '../services/shop-lease-particulars';
import { createDraftAgreement } from '../services/structured-agreement.helper';
import { agreementIdParams } from '../validators/commerce.validator';
import { agreementMoneySchema } from '../validators/common.validator';
import { collectionFields, isValidAgreementText, wordParticularsSchema } from '../validators/collection-fields';
import { asyncHandler } from '../utils/async-handler';
import { AppError } from '../utils/AppError';
import { successResponse } from '../utils/apiResponse';
import { isValidMobileNumber, normalizeMobileNumber } from '../utils/mobile.util';
import { getAuthCustomerId } from '../utils/request-context';

const {
  agreementLanguage, shopName, permittedUse, doorNumber, street, locality, city, district,
  state, pincode, ownerAge, ownerAddress, ownerParentName, ownerRelationship, ownerEmail,
  tenantAge, tenantAddress, tenantParentName, tenantRelationship, tenantEmail, witness1Name,
  witness1Address, witness2Name, witness2Address,
} = collectionFields;
const mobile = z.string().trim().max(20).refine(isValidMobileNumber).transform(normalizeMobileNumber);
const name = z.string().trim().max(200);
const body = z.object({
  agreementLanguage, shopName, permittedUse, doorNumber, street, locality, city, district,
  state, pincode, ownerAge, ownerAddress, ownerParentName, ownerRelationship, ownerEmail,
  tenantAge, tenantAddress, tenantParentName, tenantRelationship, tenantEmail, witness1Name,
  witness1Address, witness2Name, witness2Address,
  lessorName: name.optional(), lesseeName: name.optional(),
  lessorContact: mobile.or(z.literal('')).optional(), lesseeContact: mobile.or(z.literal('')).optional(),
  premisesUsage: z.literal('Commercial').optional(),
  shopAddress: z.string().max(4000).optional(),
  startDate: z.iso.datetime().nullable().optional(),
  endDate: z.iso.datetime().nullable().optional(),
  leaseAmount: agreementMoneySchema.refine((amount) => amount > 0, 'Enter a positive lease advance').nullable().optional(),
  durationMonths: z.number().int().min(1).max(2147483647).optional(),
  electricityResponsibility: z.enum(['OWNER', 'TENANT']).optional(),
  noticePeriodMonths: z.number().int().min(1).max(2147483647).optional(),
  reviewConfirmed: z.boolean().optional(),
  wordParticulars: wordParticularsSchema.omit({ paintingDeduction: true }).optional(),
}).strict().superRefine((data, ctx) => {
  for (const [key, value] of Object.entries(data)) {
    if (typeof value === 'string' && !isValidAgreementText(value))
      ctx.addIssue({ code: 'custom', path: [key], message: 'Use valid agreement text.' });
  }
});

function toData(input: z.output<typeof body>, existing?: ShopLeaseAgreementDetails) {
  const { startDate: supplied, ...fields } = input;
  // Only the derived end date and structured address may be persisted.
  delete fields.endDate;
  delete fields.shopAddress;
  const language = fields.agreementLanguage === undefined ? existing?.agreementLanguage : fields.agreementLanguage;
  if (language) assertShopLeaseLanguage(language);
  else if (!shopLeaseLanguages().length)
    throw new AppError("Online ordering for this agreement is currently unavailable. Please contact our team for assistance.", 409, 'SHOP_LEASE_UNAVAILABLE');
  const startDate = supplied === undefined ? (existing?.startDate ?? null)
    : supplied === null ? null : new Date(supplied.slice(0, 10) + 'T00:00:00Z');
  const endDate = shopLeaseEndDate(startDate, fields.durationMonths ?? existing?.durationMonths ?? 11);
  if (startDate && !endDate) throw new AppError('The lease duration exceeds the supported date range.', 400, 'INVALID_LEASE_DURATION');
  const shopAddress = [...new Set(
    (['doorNumber', 'street', 'locality', 'city', 'district', 'state', 'pincode'] as const)
      .map((key) => (fields[key] === undefined ? existing?.[key] : fields[key])?.trim())
      .filter(Boolean),
  )].join(', ');
  return { ...fields, shopAddress, startDate, endDate, reviewConfirmed: fields.reviewConfirmed ?? false };
}

function displayDetails(details: ShopLeaseAgreementDetails | null) {
  if (!details) return null;
  return {
    ...details,
    leaseAmountWords: details.leaseAmount
      ? amountWords(details.leaseAmount.toFixed(2), details.agreementLanguage === 'TAMIL')
      : null,
  };
}

const router = Router();
router.use(requireCustomerAuth);

router.post('/', validate(z.object({ body })), asyncHandler(async (req, res) => {
  const data = toData(req.body);
  const { agreement, details } = await createDraftAgreement(getAuthCustomerId(req), 'SHOP_LEASE', 'SL',
    (tx, agreementId) => tx.shopLeaseAgreementDetails.create({
      data: { agreementId, ...data, wordParticulars: data.wordParticulars ?? {} },
    }));
  successResponse(res, 'Shop lease draft created', { agreement: { ...agreement, shopLeaseDetails: displayDetails(details) } }, 201);
}));

router.get('/:agreementId', validate(agreementIdParams), asyncHandler(async (req, res) => {
  const agreement = await agreementLifecycle.loadOwned(req.params.agreementId, getAuthCustomerId(req), 'SHOP_LEASE');
  successResponse(res, 'Shop lease draft retrieved', {
    agreement: { ...toCustomerAgreement(agreement), shopLeaseDetails: displayDetails(agreement.shopLeaseDetails) },
  });
}));

router.patch('/:agreementId', validate(agreementIdParams.extend({ body })), asyncHandler(async (req, res) => {
  const { agreementId } = req.params;
  const agreement = await agreementLifecycle.loadOwned(agreementId, getAuthCustomerId(req), 'SHOP_LEASE');
  agreementLifecycle.assertEditable(agreement);
  const shopLeaseDetails = await prisma.$transaction(async (tx) => {
    const still = await tx.agreement.updateMany({ where: { id: agreementId, status: 'DRAFT' }, data: { updatedAt: new Date() } });
    if (!still.count) agreementLifecycle.assertEditable({ status: 'SUBMITTED' });
    const current = await tx.shopLeaseAgreementDetails.findUniqueOrThrow({ where: { agreementId } });
    return tx.shopLeaseAgreementDetails.update({ where: { agreementId }, data: toData(req.body, current) });
  });
  successResponse(res, 'Shop lease draft saved', {
    agreement: { ...toCustomerAgreement(agreement), shopLeaseDetails: displayDetails(shopLeaseDetails) },
  });
}));

router.post('/:agreementId/complete', validate(agreementIdParams), asyncHandler(async (req, res) => {
  const agreement = await agreementLifecycle.submit(req.params.agreementId, getAuthCustomerId(req), 'SHOP_LEASE');
  successResponse(res, 'Shop lease agreement completed', { agreement: toCustomerAgreement(agreement) });
}));

export default router;
