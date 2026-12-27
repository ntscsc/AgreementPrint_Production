import { generatePaidWord } from '../services/agreement-word.service';
import { hasFixedSender } from '../config/fixed-sender';
import { courierLabel, senderKeys } from '../services/courier-label.service';
/**
 * Admin operational APIs: dashboard, orders, documents, customers, brokers, commissions,
 * payments, pricing and activity logs.
 */

import { ActorType, CommissionStatus, OrderStatus, PaymentStatus, Prisma } from '@prisma/client';
import prisma from '../config/database';
import { asyncHandler } from '../utils/async-handler';
import { successResponse } from '../utils/apiResponse';
import {
  getAuthAdmin,
  getPagination,
  getQueryString,
  paginationMeta,
} from '../utils/request-context';
import { AppError, NotFoundError } from '../utils/AppError';
import { adminDashboardService } from '../services/admin-dashboard.service';
import { adminOrderService } from '../services/admin-order.service';
import { orderService } from '../services/order.service';
import { documentService } from '../services/document.service';
import { adminCustomerService } from '../services/admin-customer.service';
import { brokerService } from '../services/broker.service';
import { commissionService } from '../services/commission.service';
import { publicPaymentSelect } from '../services/payment.service';
import { activityLog } from '../services/activity-log.service';
import { monthlyCommissionService } from '../services/monthly-commission.service';
import { trackingUrlService } from '../services/tracking-url.service';

const boolQuery = (value: string | undefined): boolean | undefined =>
  value === undefined ? undefined : value === 'true';

export const adminOperationsController = {
  // Dashboard -------------------------------------------------------------------------------
  metrics: asyncHandler(async (_req, res) => {
    successResponse(res, 'Dashboard metrics retrieved', {
      metrics: await adminDashboardService.metrics(),
    });
  }),

  courierLabel: asyncHandler(async (req, res) => {
    const { pdf, filename } = await courierLabel(req.params.orderId);
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.send(pdf);
  }),
  completeSender: asyncHandler(async (req, res) => {
    const order = await prisma.order.findUnique({ where: { id: req.params.orderId } });
    if (!order) throw new NotFoundError('Order not found');
    if (hasFixedSender(order)) {
      successResponse(res, 'The fixed sender is already complete', {});
      return;
    }
    const data: Record<string, string> = {};
    for (const key of senderKeys) if (!order[key]?.trim()) data[key] = req.body[key];
    await prisma.order.update({ where: { id: order.id }, data });
    successResponse(res, 'Missing sender details saved', {});
  }),
  monthlyCommissions: asyncHandler(async (req, res) => {
    const { page, limit, skip } = getPagination(req.query);
    const result = await monthlyCommissionService.list(String(req.query.month), {
      search: getQueryString(req.query, 'search'),
      status: getQueryString(req.query, 'status'),
      skip,
      take: limit,
    });
    successResponse(res, 'Monthly commissions retrieved', {
      ...result,
      records: result.items,
      items: undefined,
      pagination: paginationMeta(page, limit, result.total),
    });
  }),
  monthlyCommissionDetail: asyncHandler(async (req, res) => {
    successResponse(res, 'Monthly commission details retrieved', {
      detail: await monthlyCommissionService.detail(req.params.brokerId, String(req.query.month)),
    });
  }),
  settleMonthlyCommission: asyncHandler(async (req, res) => {
    const result = await monthlyCommissionService.settle(
      req.params.brokerId,
      req.body.month,
      req.body.reviewToken,
      getAuthAdmin(req).id,
      { paymentReference: req.body.paymentReference, ipAddress: req.ip },
    );
    successResponse(
      res,
      result.alreadyRecorded
        ? 'Settlement already recorded'
        : 'Monthly commission settlement recorded',
      result,
    );
  }),
  updateTrackingUrl: asyncHandler(async (req, res) => {
    const order = await trackingUrlService.update(
      req.params.orderId,
      req.body.trackingUrl,
      getAuthAdmin(req).id,
      req.ip,
    );
    successResponse(res, 'Tracking URL updated', { order });
  }),
  updateTrackingDetails: asyncHandler(async (req, res) => {
    const order = await trackingUrlService.updateDetails(req.params.orderId, req.body, getAuthAdmin(req).id);
    successResponse(res, 'Tracking details updated', { order });
  }),
  // Orders ----------------------------------------------------------------------------------
  listOrders: asyncHandler(async (req, res) => {
    const { page, limit, skip } = getPagination(req.query);
    const from = getQueryString(req.query, 'from');
    const to = getQueryString(req.query, 'to');
    const { items, total } = await adminOrderService.list({
      status: getQueryString(req.query, 'status') as OrderStatus | undefined,
      search: getQueryString(req.query, 'search'),
      brokerId: getQueryString(req.query, 'brokerId'),
      customerId: getQueryString(req.query, 'customerId'),
      from: from ? new Date(from) : undefined,
      to: to ? new Date(to) : undefined,
      skip,
      take: limit,
    });
    successResponse(res, 'Orders retrieved successfully', {
      orders: items,
      pagination: paginationMeta(page, limit, total),
    });
  }),

  getOrder: asyncHandler(async (req, res) => {
    successResponse(res, 'Order retrieved successfully', {
      order: await adminOrderService.get(req.params.orderId),
    });
  }),

  updateOrderStatus: asyncHandler(async (req, res) => {
    const admin = getAuthAdmin(req);
    const { status, note, courierName, trackingNumber } = req.body;
    const { order, changed } = await orderService.transition(
      req.params.orderId,
      status,
      { type: 'ADMIN', adminId: admin.id },
      { note, courierName, trackingNumber, ipAddress: req.ip },
    );
    successResponse(res, changed ? 'Order status updated' : 'Order already in requested status', {
      order,
      changed,
    });
  }),

  orderAgreementPreview: asyncHandler(async (req, res) => {
    res.setHeader('Cache-Control', 'private, no-store');
    successResponse(res, 'Agreement preview generated', {
      preview: await adminOrderService.agreementPreview(req.params.orderId),
    });
  }),

  orderAgreementWord: asyncHandler(async (req, res) => {
    const document = await generatePaidWord(req.params.orderId);
    res.setHeader('Cache-Control', 'private, no-store');
    successResponse(res, 'Agreement Word document is ready', { document });
  }),

  orderAgreementPdf: asyncHandler(async (req, res) => {
    const result = await adminOrderService.agreementPdf(req.params.orderId, getAuthAdmin(req).id);
    successResponse(
      res,
      result.generated ? 'Agreement PDF generated' : 'Agreement document retrieved',
      result,
      result.generated ? 201 : 200,
    );
  }),

  downloadDocument: asyncHandler(async (req, res) => {
    const doc = await documentService.getForAdmin(req.params.documentId);
    await activityLog.record({
      actorType: 'ADMIN',
      actorId: getAuthAdmin(req).id,
      action: 'DOCUMENT_DOWNLOADED',
      entityType: 'DOCUMENT',
      entityId: doc.id,
      ipAddress: req.ip,
    });
    await documentService.send(doc, res, req.query.inline === 'true');
  }),

  // Customers -------------------------------------------------------------------------------
  listCustomers: asyncHandler(async (req, res) => {
    const { page, limit, skip } = getPagination(req.query);
    const { items, total } = await adminCustomerService.list({
      search: getQueryString(req.query, 'search'),
      isActive: boolQuery(getQueryString(req.query, 'isActive')),
      skip,
      take: limit,
    });
    successResponse(res, 'Customers retrieved successfully', {
      customers: items,
      pagination: paginationMeta(page, limit, total),
    });
  }),

  getCustomer: asyncHandler(async (req, res) => {
    successResponse(res, 'Customer retrieved successfully', {
      customer: await adminCustomerService.get(req.params.id),
    });
  }),

  setCustomerStatus: asyncHandler(async (req, res) => {
    const customer = await adminCustomerService.setActive(
      req.params.id,
      req.body.isActive,
      getAuthAdmin(req).id,
      req.ip,
    );
    successResponse(res, req.body.isActive ? 'Customer activated' : 'Customer deactivated', {
      customer,
    });
  }),

  // Brokers ---------------------------------------------------------------------------------
  createBroker: asyncHandler(async (req, res) => {
    const broker = await brokerService.create(req.body, getAuthAdmin(req).id);
    successResponse(res, 'Broker created successfully', { broker }, 201);
  }),

  listBrokers: asyncHandler(async (req, res) => {
    const { page, limit, skip } = getPagination(req.query);
    const { items, total } = await brokerService.list({
      search: getQueryString(req.query, 'search'),
      isActive: boolQuery(getQueryString(req.query, 'isActive')),
      skip,
      take: limit,
    });
    successResponse(res, 'Brokers retrieved successfully', {
      brokers: items,
      pagination: paginationMeta(page, limit, total),
    });
  }),

  getBroker: asyncHandler(async (req, res) => {
    successResponse(res, 'Broker retrieved successfully', {
      broker: await brokerService.get(req.params.id),
    });
  }),

  updateBroker: asyncHandler(async (req, res) => {
    const broker = await brokerService.update(req.params.id, req.body, getAuthAdmin(req).id);
    successResponse(res, 'Broker updated successfully', { broker });
  }),

  setBrokerStatus: asyncHandler(async (req, res) => {
    const broker = await brokerService.update(
      req.params.id,
      { isActive: req.body.isActive },
      getAuthAdmin(req).id,
    );
    successResponse(res, req.body.isActive ? 'Broker activated' : 'Broker deactivated', { broker });
  }),

  brokerReferrals: asyncHandler(async (req, res) => {
    const { page, limit, skip } = getPagination(req.query);
    const { items, total } = await brokerService.referrals(req.params.id, skip, limit);
    successResponse(res, 'Referrals retrieved successfully', {
      referrals: items,
      pagination: paginationMeta(page, limit, total),
    });
  }),

  // Commissions -----------------------------------------------------------------------------
  listCommissions: asyncHandler(async (req, res) => {
    const { page, limit, skip } = getPagination(req.query);
    const { items, total, totalCommissionAmount } = await commissionService.list({
      status: getQueryString(req.query, 'status') as CommissionStatus | undefined,
      brokerId: getQueryString(req.query, 'brokerId'),
      skip,
      take: limit,
    });
    successResponse(res, 'Commissions retrieved successfully', {
      commissions: items,
      totalCommissionAmount,
      pagination: paginationMeta(page, limit, total),
    });
  }),

  getCommission: asyncHandler(async (req, res) => {
    successResponse(res, 'Commission retrieved successfully', {
      commission: await commissionService.get(req.params.id),
    });
  }),

  updateCommissionStatus: asyncHandler(async (req, res) => {
    const commission = await commissionService.updateStatus(
      req.params.id,
      req.body.status,
      getAuthAdmin(req).id,
      {
        paymentReference: req.body.paymentReference,
        notes: req.body.notes,
        ipAddress: req.ip,
      },
    );
    successResponse(res, 'Commission status updated', { commission });
  }),

  // Payments --------------------------------------------------------------------------------
  listPayments: asyncHandler(async (req, res) => {
    const { page, limit, skip } = getPagination(req.query);
    const search = getQueryString(req.query, 'search');
    const where: Prisma.PaymentWhereInput = {
      status: getQueryString(req.query, 'status') as PaymentStatus | undefined,
      orderId: getQueryString(req.query, 'orderId'),
      ...(search
        ? {
            OR: [
              { razorpayOrderId: { contains: search } },
              { razorpayPaymentId: { contains: search } },
              { order: { orderNumber: { contains: search, mode: 'insensitive' } } },
            ],
          }
        : {}),
    };
    const [items, total] = await prisma.$transaction([
      prisma.payment.findMany({
        where,
        select: {
          ...publicPaymentSelect,
          order: { select: { orderNumber: true, customerId: true } },
        },
        orderBy: { createdAt: 'desc' },
        skip,
        take: limit,
      }),
      prisma.payment.count({ where }),
    ]);
    successResponse(res, 'Payments retrieved successfully', {
      payments: items,
      pagination: paginationMeta(page, limit, total),
    });
  }),

  getPayment: asyncHandler(async (req, res) => {
    const payment = await prisma.payment.findUnique({
      where: { id: req.params.id },
      select: {
        ...publicPaymentSelect,
        verificationSource: true,
        gatewayResponse: true,
        order: {
          select: {
            id: true,
            orderNumber: true,
            status: true,
            totalAmount: true,
            customerId: true,
          },
        },
      },
    });
    if (!payment) throw new NotFoundError('Payment not found');
    successResponse(res, 'Payment retrieved successfully', { payment });
  }),

  // Pricing ---------------------------------------------------------------------------------
  listStampOptions: asyncHandler(async (_req, res) => {
    const options = await prisma.stampPaperOption.findMany({ orderBy: { stampValue: 'asc' } });
    successResponse(res, 'Stamp paper options retrieved', { options });
  }),

  createStampOption: asyncHandler(async (req, res) => {
    const exists = await prisma.stampPaperOption.findUnique({ where: { code: req.body.code } });
    if (exists) throw new AppError('Stamp paper option code already exists', 409, 'CONFLICT');
    const option = await prisma.stampPaperOption.create({
      data: { ...req.body, applicableAgreementTypes: req.body.applicableAgreementTypes ?? [] },
    });
    await activityLog.record({
      actorType: 'ADMIN',
      actorId: getAuthAdmin(req).id,
      action: 'STAMP_OPTION_CREATED',
      entityType: 'STAMP_PAPER_OPTION',
      entityId: option.id,
      metadata: req.body,
    });
    successResponse(res, 'Stamp paper option created', { option }, 201);
  }),

  updateStampOption: asyncHandler(async (req, res) => {
    const exists = await prisma.stampPaperOption.findUnique({ where: { id: req.params.id } });
    if (!exists) throw new NotFoundError('Stamp paper option not found');
    const option = await prisma.stampPaperOption.update({
      where: { id: req.params.id },
      data: req.body,
    });
    await activityLog.record({
      actorType: 'ADMIN',
      actorId: getAuthAdmin(req).id,
      action: 'STAMP_OPTION_UPDATED',
      entityType: 'STAMP_PAPER_OPTION',
      entityId: option.id,
      metadata: req.body,
    });
    successResponse(res, 'Stamp paper option updated', { option });
  }),

  // Activity logs ---------------------------------------------------------------------------
  listActivity: asyncHandler(async (req, res) => {
    const { page, limit, skip } = getPagination(req.query, 50, 200);
    const { items, total } = await activityLog.list({
      entityType: getQueryString(req.query, 'entityType'),
      entityId: getQueryString(req.query, 'entityId'),
      action: getQueryString(req.query, 'action'),
      actorType: getQueryString(req.query, 'actorType') as ActorType | undefined,
      skip,
      take: limit,
    });
    successResponse(res, 'Activity logs retrieved', {
      logs: items,
      pagination: paginationMeta(page, limit, total),
    });
  }),
};
