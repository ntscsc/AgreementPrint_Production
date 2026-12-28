import { z } from 'zod';
import { Router } from 'express';
import { requireAdminAccess } from '../middleware/admin-auth.middleware';
import { validate } from '../middleware/validate.middleware';
import { adminOperationsController as c } from '../controllers/admin-operations.controller';
import * as v from '../validators/admin-operations.validator';
import * as monthly from '../validators/monthly-commission.validator';
import { visitorMetrics, istDay } from '../services/visitor.service';

/** /api/v1/admin - operational APIs (admin only) */
const router = Router();
router.use(requireAdminAccess);

router.get('/dashboard/metrics', c.metrics);
router.get('/dashboard/visitors', async (_req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  try {
    const now = new Date();
    const metrics = await visitorMetrics(now);
    res.json({
      success: true,
      data: {
        ...metrics,
        count: metrics.today,
        day: istDay(now),
        timezone: 'Asia/Kolkata',
      },
    });
  } catch {
    res.status(503).json({ success: false, message: 'Visitor analytics unavailable' });
  }
});

router.get('/orders', validate(v.adminListOrdersSchema), c.listOrders);
router.get('/orders/:orderId/courier-label', validate(v.adminOrderIdParams), c.courierLabel);
router.patch(
  '/orders/:orderId/courier-sender',
  validate(
    z.object({
      params: v.adminOrderIdParams.shape.params,
      body: z
        .object({
          senderName: z.string().trim().min(2).max(200),
          senderMobile: z
            .string()
            .trim()
            .regex(/^(?:\+91)?[6-9]\d{9}$/),
          senderAddress: z.string().trim().min(5).max(500),
          senderCity: z.string().trim().min(2).max(100),
          senderState: z.string().trim().min(2).max(100),
          senderPincode: z.string().regex(/^[1-9]\d{5}$/),
        })
        .strict(),
    }),
  ),
  c.completeSender,
);
router.get('/orders/:orderId', validate(v.adminOrderIdParams), c.getOrder);
router.patch('/orders/:orderId/tracking-details', validate(z.object({
  params: v.adminOrderIdParams.shape.params,
  body: z.object({
    courierName: z.string().trim().min(1).max(100).nullable(),
    trackingNumber: z.string().trim().min(1).max(100).nullable(),
  }).strict().refine((value) => (value.courierName === null) === (value.trackingNumber === null),
    { message: 'Provide both courier name and POD ID, or remove both details' }),
})), c.updateTrackingDetails);
router.patch(
  '/orders/:orderId/tracking-url',
  validate(monthly.updateTrackingUrlSchema),
  c.updateTrackingUrl,
);
router.patch(
  '/orders/:orderId/status',
  validate(v.adminUpdateOrderStatusSchema),
  c.updateOrderStatus,
);
router.get(
  '/orders/:orderId/agreement-preview',
  validate(v.adminOrderIdParams),
  c.orderAgreementPreview,
);
router.post('/orders/:orderId/agreement-word', validate(v.adminOrderIdParams), c.orderAgreementWord);
router.post('/orders/:orderId/agreement-pdf', validate(v.adminOrderIdParams), c.orderAgreementPdf);

router.get(
  '/documents/:documentId/download',
  validate(v.adminDocumentIdParams),
  c.downloadDocument,
);

router.get('/customers', validate(v.adminListCustomersSchema), c.listCustomers);
router.get('/customers/:id', validate(v.adminIdParams), c.getCustomer);
router.patch('/customers/:id/status', validate(v.adminSetActiveSchema), c.setCustomerStatus);

router.post('/brokers', validate(v.adminCreateBrokerSchema), c.createBroker);
router.get('/brokers', validate(v.adminListBrokersSchema), c.listBrokers);
router.get('/brokers/:id', validate(v.adminIdParams), c.getBroker);
router.patch('/brokers/:id', validate(v.adminUpdateBrokerSchema), c.updateBroker);
router.patch('/brokers/:id/status', validate(v.adminSetActiveSchema), c.setBrokerStatus);
router.get('/brokers/:id/referrals', validate(v.adminPagedIdSchema), c.brokerReferrals);

// Static monthly collection/detail routes must precede /commissions/:id.
router.get(
  '/commissions/monthly',
  validate(monthly.monthlyCommissionListSchema),
  c.monthlyCommissions,
);
router.get(
  '/commissions/monthly/:brokerId',
  validate(monthly.monthlyCommissionDetailSchema),
  c.monthlyCommissionDetail,
);
router.post(
  '/commissions/monthly/:brokerId/settle',
  validate(monthly.monthlyCommissionSettleSchema),
  c.settleMonthlyCommission,
);
router.get('/commissions', validate(v.adminListCommissionsSchema), c.listCommissions);
router.get('/commissions/:id', validate(v.adminIdParams), c.getCommission);
router.patch(
  '/commissions/:id/status',
  validate(v.adminUpdateCommissionStatusSchema),
  c.updateCommissionStatus,
);

router.get('/payments', validate(v.adminListPaymentsSchema), c.listPayments);
router.get('/payments/:id', validate(v.adminIdParams), c.getPayment);

router.get('/stamp-paper-options', c.listStampOptions);
router.post('/stamp-paper-options', validate(v.adminCreateStampOptionSchema), c.createStampOption);
router.patch(
  '/stamp-paper-options/:id',
  validate(v.adminUpdateStampOptionSchema),
  c.updateStampOption,
);

router.get('/activity-logs', validate(v.adminListActivitySchema), c.listActivity);

export default router;
