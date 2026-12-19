/**
 * Generic customer agreement endpoints: history, validation, preview/PDF, documents,
 * stamp paper, pricing and referral code.
 */

import { shopLeaseLanguages } from '../config/shop-lease';
import { AgreementStatus } from '@prisma/client';
import { asyncHandler } from '../utils/async-handler';
import { successResponse } from '../utils/apiResponse';
import {
  getAuthCustomerId,
  getPagination,
  getQueryString,
  paginationMeta,
} from '../utils/request-context';
import { agreementService, toCustomerAgreement } from '../services/agreement.service';
import { agreementLifecycle } from '../services/agreement-lifecycle.service';
import { agreementDocumentService } from '../services/agreement-document.service';
import { documentService } from '../services/document.service';
import { checkoutService } from '../services/checkout.service';
import { activePricing, fromPaise } from '../services/pricing-configuration.service';
import { pricingService } from '../services/pricing.service';

export const agreementController = {
  list: asyncHandler(async (req, res) => {
    const { page, limit, skip } = getPagination(req.query);
    const { items, total } = await agreementService.list(getAuthCustomerId(req), {
      status: getQueryString(req.query, 'status') as AgreementStatus | undefined,
      type: getQueryString(req.query, 'type'),
      skip,
      take: limit,
    });
    successResponse(res, 'Agreements retrieved successfully', {
      agreements: items,
      pagination: paginationMeta(page, limit, total),
    });
  }),

  get: asyncHandler(async (req, res) => {
    const agreement = await agreementService.get(req.params.agreementId, getAuthCustomerId(req));
    successResponse(res, 'Agreement retrieved successfully', { agreement });
  }),

  validate: asyncHandler(async (req, res) => {
    const result = await agreementService.validate(req.params.agreementId, getAuthCustomerId(req));
    successResponse(
      res,
      result.valid ? 'Agreement is valid' : 'Agreement has validation errors',
      result,
    );
  }),

  preview: asyncHandler(async (req, res) => {
    const agreement = await agreementLifecycle.loadOwned(
      req.params.agreementId,
      getAuthCustomerId(req),
    );
    res.setHeader('Cache-Control', 'private, no-store');
    const preview = await agreementDocumentService.preview(agreement, true);
    successResponse(res, 'Agreement preview generated', {
      preview,
      ...(agreement.agreementType.code === 'CUSTOMIZED_LEGAL' ? {} : { agreement: toCustomerAgreement(agreement) }),
    });
  }),

  documents: asyncHandler(async (req, res) => {
    const agreement = await agreementLifecycle.loadOwned(
      req.params.agreementId,
      getAuthCustomerId(req),
    );
    const documents = await documentService.listForAgreement(agreement.id);
    successResponse(res, 'Documents retrieved successfully', { documents });
  }),

  selectStampPaper: asyncHandler(async (req, res) => {
    const pricing = await checkoutService.selectStampPaper(
      req.params.agreementId,
      getAuthCustomerId(req),
      req.body.optionCode,
    );
    successResponse(res, 'Stamp paper selected', { pricing });
  }),

  pricing: asyncHandler(async (req, res) => {
    const pricing = await checkoutService.getPricing(
      req.params.agreementId,
      getAuthCustomerId(req),
      req.query.deliveryRegion ? { deliveryRegion: String(req.query.deliveryRegion) } : undefined,
    );
    res.setHeader('Cache-Control', 'no-store');
    successResponse(res, 'Pricing calculated', { pricing });
  }),

  applyReferral: asyncHandler(async (req, res) => {
    const referral = await checkoutService.applyReferralCode(
      req.params.agreementId,
      getAuthCustomerId(req),
      req.body.agentCode,
    );
    successResponse(res, 'Referral code applied', { referral });
  }),

  removeReferral: asyncHandler(async (req, res) => {
    await checkoutService.removeReferralCode(req.params.agreementId, getAuthCustomerId(req));
    successResponse(res, 'Referral code removed');
  }),

  stampPaperOptions: asyncHandler(async (req, res) => {
    const options = await pricingService.listOptionsForType(
      getQueryString(req.query, 'agreementType'),
    );
    const config = await activePricing();
    const typeCode = getQueryString(req.query, 'agreementType') as
      keyof typeof config.configuration.standard | undefined;
    const prices = typeCode ? config.configuration.standard[typeCode] : undefined;
    const available = typeCode !== 'SHOP_LEASE' ||
      (config.configuration.shopLeasePricingApproved && shopLeaseLanguages().length > 0);
    successResponse(res, 'Stamp paper options retrieved', {
      options: (available ? options : []).map((o) => ({
        id: o.id,
        code: o.code,
        label: o.label,
        stampValue: o.stampValue,
        price: o.price,
        agreementPrice:
          prices
            ? fromPaise(prices[String(o.stampValue) as '100' | '200']).toFixed(2)
            : null,
        applicableAgreementTypes: o.applicableAgreementTypes,
      })),
    });
  }),
};
