import paymentLogger from '../utils/logger';
import { OrderStatus } from '@prisma/client';
import { asyncHandler } from '../utils/async-handler';
import { successResponse } from '../utils/apiResponse';
import {
  getAuthCustomerId,
  getPagination,
  getQueryString,
  paginationMeta,
} from '../utils/request-context';
import { orderService } from '../services/order.service';
import { paymentService } from '../services/payment.service';
import { documentService } from '../services/document.service';
import { notificationService } from '../services/notification.service';
import { NotFoundError } from '../utils/AppError';

export const orderController = {
  create: asyncHandler(async (req, res) => {
    const { agreementId, reviewToken, ...delivery } = req.body;
    const { order, created } = await orderService.createOrder(
      getAuthCustomerId(req),
      agreementId,
      delivery,
      reviewToken,
    );
    successResponse(
      res,
      created ? 'Order created successfully' : 'Order updated successfully',
      { order },
      created ? 201 : 200,
    );
  }),

  list: asyncHandler(async (req, res) => {
    const { page, limit, skip } = getPagination(req.query);
    const { items, total } = await orderService.listCustomerOrders(
      getAuthCustomerId(req),
      skip,
      limit,
      getQueryString(req.query, 'status') as OrderStatus | undefined,
    );
    successResponse(res, 'Orders retrieved successfully', {
      orders: items,
      pagination: paginationMeta(page, limit, total),
    });
  }),

  get: asyncHandler(async (req, res) => {
    const order = await orderService.getCustomerOrder(getAuthCustomerId(req), req.params.orderId);
    successResponse(res, 'Order retrieved successfully', { order });
  }),

  tracking: asyncHandler(async (req, res) => {
    const tracking = await orderService.getTracking(getAuthCustomerId(req), req.params.orderId);
    successResponse(res, 'Order tracking retrieved successfully', { tracking });
  }),
};

export const paymentController = {
  status: asyncHandler(async (req, res) => {
    const result = await paymentService.reconcileCustomer(getAuthCustomerId(req), req.body.orderId);
    paymentLogger.info('Payment status checked', {
      requestId: res.locals.requestId,
      orderId: req.body.orderId,
      outcome: result.status,
    });
    successResponse(res, 'Payment status checked', result);
  }),
  initiate: asyncHandler(async (req, res) => {
    const checkout = await paymentService.initiate(getAuthCustomerId(req), req.body.orderId);
    successResponse(res, 'Payment initiated', { checkout }, 201);
  }),

  verify: asyncHandler(async (req, res) => {
    const payment = await paymentService.verifyCheckout(getAuthCustomerId(req), req.body, req.ip);
    successResponse(
      res,
      payment.status === 'COMPLETED'
        ? 'Payment verified successfully'
        : 'Payment is being processed',
      { payment },
    );
  }),

  failure: asyncHandler(async (req, res) => {
    const payment = await paymentService.reportFailure(getAuthCustomerId(req), req.body);
    successResponse(res, 'Payment failure recorded', { payment });
  }),

  list: asyncHandler(async (req, res) => {
    const { page, limit, skip } = getPagination(req.query);
    const { items, total } = await paymentService.listForCustomer(
      getAuthCustomerId(req),
      skip,
      limit,
    );
    successResponse(res, 'Payments retrieved successfully', {
      payments: items,
      pagination: paginationMeta(page, limit, total),
    });
  }),

  webhook: asyncHandler(async (req, res) => {
    const signature = req.get('x-razorpay-signature');
    const result = await paymentService.handleWebhook(req.rawBody, signature);
    paymentLogger.info('Payment webhook', {
      requestId: res.locals.requestId,
      handled: result.handled,
      event: ['payment.authorized', 'payment.captured', 'payment.failed', 'order.paid'].includes(
        result.event ?? '',
      )
        ? result.event
        : 'other',
    });
    successResponse(res, 'Webhook processed', result);
  }),
};

export const documentController = {
  download: asyncHandler(async (req, res) => {
    const doc = await documentService.getForCustomer(req.params.documentId, getAuthCustomerId(req));
    await documentService.send(doc, res, req.query.inline === 'true');
  }),
};

export const notificationController = {
  list: asyncHandler(async (req, res) => {
    const { page, limit, skip } = getPagination(req.query);
    const { items, total, unread } = await notificationService.listForCustomer(
      getAuthCustomerId(req),
      skip,
      limit,
    );
    successResponse(res, 'Notifications retrieved successfully', {
      notifications: items,
      unread,
      pagination: paginationMeta(page, limit, total),
    });
  }),

  markRead: asyncHandler(async (req, res) => {
    const ok = await notificationService.markRead(
      getAuthCustomerId(req),
      req.params.notificationId,
    );
    if (!ok) throw new NotFoundError('Notification not found');
    successResponse(res, 'Notification marked as read');
  }),
};
