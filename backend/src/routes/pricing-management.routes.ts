import { Router } from 'express';
import { z } from 'zod';
import prisma from '../config/database';
import { requireAdminAccess } from '../middleware/admin-auth.middleware';
import { validate } from '../middleware/validate.middleware';
import { asyncHandler } from '../utils/async-handler';
import { getAuthAdmin, getPagination, paginationMeta } from '../utils/request-context';
import { successResponse } from '../utils/apiResponse';
import {
  activePricing,
  configurationSchema,
  savePricing,
} from '../services/pricing-configuration.service';
import {
  getCustomizedRequest,
  getCustomizedRequestSource,
  publishQuotation,
} from '../services/customized-quotation.service';
import { customizedRequestWhere } from '../services/customized-request-policy.service';
import { activityLog } from '../services/activity-log.service';
import { documentService } from '../services/document.service';
import { paymentService } from '../services/payment.service';
import { AppError } from '../utils/AppError';

const router = Router();
router.use(requireAdminAccess);
router.get(
  '/pricing',
  asyncHandler(async (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    successResponse(res, 'Pricing configuration', { pricing: await activePricing() });
  }),
);
router.put(
  '/pricing',
  validate(
    z.object({
      body: z
        .object({
          expectedVersion: z.number().int().positive(),
          configuration: configurationSchema,
        })
        .strict(),
    }),
  ),
  asyncHandler(async (req, res) => {
    successResponse(res, 'Pricing changes saved', {
      pricing: await savePricing(
        getAuthAdmin(req),
        req.body.expectedVersion,
        req.body.configuration,
      ),
    });
  }),
);
const params = z.object({ agreementId: z.string().uuid() });
router.get(
  '/customized-requests',
  validate(
    z.object({
      query: z
        .object({
          page: z.string().regex(/^\d+$/).optional(),
          limit: z.string().regex(/^\d+$/).optional(),
          scope: z.enum(['requests', 'history']).optional(),
          status: z
            .enum([
              'AWAITING_REVIEW',
              'UNDER_REVIEW',
              'QUOTATION_AVAILABLE',
              'AWAITING_PAYMENT',
              'PAID',
              'PROCESSING',
              'PRINTED',
              'DISPATCHED',
              'DELIVERED',
            ])
            .optional(),
        })
        .strict(),
    }),
  ),
  asyncHandler(async (req, res) => {
    const { page, limit, skip } = getPagination(req.query);
    const status = req.query.status as string | undefined;
    const where = await customizedRequestWhere(
      status,
      req.query.scope === 'history' ? 'history' : 'requests',
    );
    const [requests, total] = await prisma.$transaction([
      prisma.agreement.findMany({
        where,
        skip,
        take: limit,
        orderBy: [{ submittedAt: 'desc' }, { id: 'desc' }],
        select: {
          id: true,
          referenceNumber: true,
          submittedAt: true,
          status: true,
          customer: { select: { fullName: true } },
          customizedDetails: {
            select: {
              contactMobile: true,
              reviewStatus: true,
              quotationAmount: true,
              sourceDocument: { select: { id: true, originalFilename: true } },
            },
          },
          order: {
            select: {
              status: true,
              paidAt: true,
              _count: { select: { payments: { where: { razorpayOrderId: { not: null } } } } },
              payments: { where: { status: 'COMPLETED' }, select: { id: true } },
            },
          },
        },
      }),
      prisma.agreement.count({ where }),
    ]);
    successResponse(res, 'Customized requests', {
      requests: requests.map((a) => ({
        ...a,
        displayStatus:
          a.order?.paidAt && a.order.payments.length
            ? a.order.status
            : a.order?._count.payments
              ? 'AWAITING_PAYMENT'
              : a.customizedDetails?.reviewStatus || 'HISTORICAL_RECORD',
      })),
      pagination: paginationMeta(page, limit, total),
    });
  }),
);
router.get(
  '/customized-requests/:agreementId',
  validate(z.object({ params })),
  asyncHandler(async (req, res) => {
    res.setHeader('Cache-Control', 'private, no-store');
    successResponse(res, 'Customized request', {
      request: await getCustomizedRequest(req.params.agreementId),
    });
  }),
);
router.get(
  '/customized-requests/:agreementId/source',
  validate(z.object({ params })),
  asyncHandler(async (req, res) => {
    const source = await getCustomizedRequestSource(req.params.agreementId);
    res.setHeader('Cache-Control', 'private, no-store');
    await activityLog.record({
      actorType: 'ADMIN',
      actorId: getAuthAdmin(req).id,
      action: 'CUSTOMIZED_SOURCE_DOWNLOAD_REQUESTED',
      entityType: 'AGREEMENT',
      entityId: req.params.agreementId,
      metadata: { documentId: source.id },
      ipAddress: req.ip,
    });
    await documentService.send(source, res);
  }),
);
router.post(
  '/customized-requests/:agreementId/reconcile-payment',
  validate(z.object({ params })),
  asyncHandler(async (req, res) => {
    const a = await getCustomizedRequest(req.params.agreementId);
    const reconciliation = a.order
      ? await paymentService.reconcileForAdmin(a.order.id, getAuthAdmin(req).id)
      : {
          locked: false,
          message: 'No payment order exists. The first quotation can be published.',
        };
    successResponse(res, 'Payment status checked', { reconciliation });
  }),
);
router.post(
  '/customized-requests/:agreementId/quotation',
  validate(
    z.object({
      params,
      body: z
        .object({
          expectedVersion: z.number().int().min(0),
          amountPaise: z.number().int().positive().max(999999999),
          notes: z.string().trim().max(1000).optional(),
          contacted: z.literal(true),
        })
        .strict(),
    }),
  ),
  asyncHandler(async (req, res) => {
    await publishQuotation(req.params.agreementId, getAuthAdmin(req).id, req.body);
    successResponse(res, 'Quotation published', {
      request: await getCustomizedRequest(req.params.agreementId),
    });
  }),
);
router.post(
  '/customized-requests/:agreementId/review',
  validate(z.object({ params })),
  asyncHandler(async (req, res) => {
    const changed = await prisma.customizedAgreementDetails.updateMany({
      where: {
        agreementId: req.params.agreementId,
        quotationVersion: 0,
        agreement: {
          status: 'SUBMITTED',
          OR: [
            { order: { is: null } },
            {
              order: {
                is: {
                  status: 'PENDING_PAYMENT',
                  paidAt: null,
                  payments: {
                    none: {
                      OR: [
                        { razorpayOrderId: { not: null } },
                        { status: { in: ['COMPLETED', 'REFUNDED'] } },
                      ],
                    },
                  },
                },
              },
            },
          ],
        },
      },
      data: { reviewStatus: 'UNDER_REVIEW' },
    });
    if (!changed.count)
      throw new AppError('Request is not awaiting review', 409, 'INVALID_STATUS_TRANSITION');
    successResponse(res, 'Request under review');
  }),
);
export default router;
