import { Router } from 'express';
import { requireCustomerAuth } from '../middleware/auth.middleware';
import { validate } from '../middleware/validate.middleware';
import { agreementController } from '../controllers/agreement.controller';
import {
  documentController,
  notificationController,
  orderController,
  paymentController,
} from '../controllers/order.controller';
import {
  createOrderSchema,
  documentIdParams,
  initiatePaymentSchema,
  listOrdersSchema,
  listQuerySchema,
  notificationIdParams,
  orderIdParams,
  paymentFailureSchema,
  stampPaperOptionsQuerySchema,
  verifyPaymentSchema,
} from '../validators/commerce.validator';

/** Public catalogue: stamp paper options (no personal data) */
export const stampPaperRoutes = Router();
stampPaperRoutes.get(
  '/',
  validate(stampPaperOptionsQuerySchema),
  agreementController.stampPaperOptions,
);

/** /api/v1/orders */
export const orderRoutes = Router();
orderRoutes.use(requireCustomerAuth);
orderRoutes.post('/', validate(createOrderSchema), orderController.create);
orderRoutes.get('/', validate(listOrdersSchema), orderController.list);
orderRoutes.get('/:orderId', validate(orderIdParams), orderController.get);
orderRoutes.get('/:orderId/tracking', validate(orderIdParams), orderController.tracking);

/** /api/v1/payments */
export const paymentRoutes = Router();
// Razorpay webhook: authenticated by HMAC signature over the raw body, not by JWT
paymentRoutes.post('/razorpay/webhook', paymentController.webhook);
paymentRoutes.use(requireCustomerAuth);
paymentRoutes.get('/', validate(listQuerySchema), paymentController.list);
paymentRoutes.post('/razorpay/status', validate(initiatePaymentSchema), paymentController.status);
paymentRoutes.post('/razorpay/order', validate(initiatePaymentSchema), paymentController.initiate);
paymentRoutes.post('/razorpay/verify', validate(verifyPaymentSchema), paymentController.verify);
paymentRoutes.post('/razorpay/failure', validate(paymentFailureSchema), paymentController.failure);

/** /api/v1/documents */
export const documentRoutes = Router();
documentRoutes.use(requireCustomerAuth);
documentRoutes.get(
  '/:documentId/download',
  validate(documentIdParams),
  documentController.download,
);

/** /api/v1/customer/notifications */
export const notificationRoutes = Router();
notificationRoutes.use(requireCustomerAuth);
notificationRoutes.get('/', validate(listQuerySchema), notificationController.list);
notificationRoutes.patch(
  '/:notificationId/read',
  validate(notificationIdParams),
  notificationController.markRead,
);
