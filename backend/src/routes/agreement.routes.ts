import prisma from '../config/database';
import { asyncHandler } from '../utils/async-handler';
import { getAuthCustomerId } from '../utils/request-context';
import { successResponse } from '../utils/apiResponse';
import { agreementLifecycle } from '../services/agreement-lifecycle.service';
import { isValidMobileNumber, normalizeMobileNumber } from '../utils/mobile.util';
import { AppError } from '../utils/AppError';
import { z } from 'zod';
import { Router } from 'express';
import { requireCustomerAuth } from '../middleware/auth.middleware';
import { validate } from '../middleware/validate.middleware';
import { agreementController as c } from '../controllers/agreement.controller';
import {
  agreementIdParams,
  applyReferralSchema,
  listAgreementsSchema,
  selectStampPaperSchema,
} from '../validators/commerce.validator';

/** /api/v1/agreements - type-independent customer agreement operations */
const router = Router();
router.use(requireCustomerAuth);

router.get('/', validate(listAgreementsSchema), c.list);
router.patch(
  '/:agreementId/request-contact',
  validate(
    z.object({
      params: agreementIdParams.shape.params,
      body: z
        .object({
          contactMobile: z
            .string()
            .trim()
            .max(20)
            .regex(/^\+?[0-9][0-9 ()-]*$/)
            .refine(isValidMobileNumber)
            .transform(normalizeMobileNumber),
          contactEmail: z.union([z.string().trim().email().max(254), z.literal('')]).optional(),
        })
        .strict(),
    }),
  ),
  asyncHandler(async (req, res) => {
    const id = req.params.agreementId;
    await agreementLifecycle.loadOwned(id, getAuthCustomerId(req), 'CUSTOMIZED_LEGAL');
    await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM agreements WHERE id = ${id} FOR UPDATE`;
      const a = await tx.agreement.findUniqueOrThrow({
        where: { id },
        include: { customizedDetails: true, order: { include: { payments: true } } },
      });
      if (
        a.customizedDetails?.quotationVersion ||
        a.order?.paidAt ||
        a.order?.payments.some((p) => p.razorpayOrderId || p.status === 'COMPLETED')
      )
        throw new AppError(
          'Contact details are locked after quotation or payment initiation.',
          409,
          'CONTACT_LOCKED',
        );
      await tx.customizedAgreementDetails.update({
        where: { agreementId: id },
        data: {
          contactMobile: req.body.contactMobile,
          contactEmail: req.body.contactEmail || null,
        },
      });
      await tx.activityLog.create({
        data: {
          actorType: 'CUSTOMER',
          actorId: getAuthCustomerId(req),
          action: 'REQUEST_CONTACT_UPDATED',
          entityType: 'AGREEMENT',
          entityId: id,
        },
      });
    });
    successResponse(res, 'Contact details saved');
  }),
);
router.delete('/:agreementId', validate(agreementIdParams), c.delete);
router.get('/:agreementId', validate(agreementIdParams), c.get);
router.post('/:agreementId/validate', validate(agreementIdParams), c.validate);
router.get('/:agreementId/preview', validate(agreementIdParams), c.preview);
// Customers receive rendered pages through /preview; PDF generation is admin-only.
router.get('/:agreementId/documents', validate(agreementIdParams), c.documents);
router.put('/:agreementId/stamp-paper', validate(selectStampPaperSchema), c.selectStampPaper);
router.get(
  '/:agreementId/pricing',
  validate(
    z.object({
      params: agreementIdParams.shape.params,
      query: z
        .object({ deliveryRegion: z.enum(['CHENNAI', 'OTHER_DISTRICT']).optional() })
        .strict(),
    }),
  ),
  c.pricing,
);
router.put('/:agreementId/referral', validate(applyReferralSchema), c.applyReferral);
router.delete('/:agreementId/referral', validate(agreementIdParams), c.removeReferral);

export default router;
