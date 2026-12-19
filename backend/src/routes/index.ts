import pricingManagementRoutes from './pricing-management.routes';
import { Router } from 'express';
import healthRoutes from './health.routes';
import authRoutes from './auth.routes';
import adminAuthRoutes from './admin-auth.routes';
import customerRoutes from './customer.routes';
import agreementTypeRoutes from './agreement-type.routes';
import adminAgreementTypeRoutes from './admin-agreement-type.routes';
import adminAgreementTemplateRoutes from './admin-agreement-template.routes';
import houseRentalRoutes from './house-rental.routes';
import leaseRoutes from './lease.routes';
import shopLeaseRoutes from './shop-lease.routes';
import shopRentalRoutes from './shop-rental.routes';
import customizedLegalRoutes from './customized-legal.routes';
import agreementRoutes from './agreement.routes';
import adminOperationsRoutes from './admin-operations.routes';
import {
  documentRoutes,
  notificationRoutes,
  orderRoutes,
  paymentRoutes,
  stampPaperRoutes,
} from './commerce.routes';
import config from '../config/env';
import rentReceiptRoutes from './rent-receipt.routes';
import visitorRoutes from './visitor.routes';

const router = Router();

// API version prefix
const apiVersion = `/${config.apiVersion}`;

// Mount routes
router.use(apiVersion, healthRoutes);
router.use(`${apiVersion}/analytics`, visitorRoutes);
router.use(`${apiVersion}/auth`, authRoutes);
router.use(`${apiVersion}/auth`, adminAuthRoutes);
router.use(`${apiVersion}/customer/notifications`, notificationRoutes);
router.use(`${apiVersion}/customer`, customerRoutes);
router.use(`${apiVersion}/rent-receipts`, rentReceiptRoutes);
router.use(`${apiVersion}/agreement-types`, agreementTypeRoutes);
router.use(`${apiVersion}/admin/agreement-types`, adminAgreementTypeRoutes);
router.use(`${apiVersion}/admin`, pricingManagementRoutes);
router.use(`${apiVersion}/admin`, adminOperationsRoutes);
router.use(`${apiVersion}/admin`, adminAgreementTemplateRoutes);
router.use(`${apiVersion}/agreements/house-rental`, houseRentalRoutes);
router.use(`${apiVersion}/agreements/lease`, leaseRoutes);
router.use(`${apiVersion}/agreements/shop-lease`, shopLeaseRoutes);
router.use(`${apiVersion}/agreements/shop-rental`, shopRentalRoutes);
router.use(`${apiVersion}/agreements/customized-legal`, customizedLegalRoutes);

// Type-independent agreement operations (after type-specific routers)
router.use(`${apiVersion}/agreements`, agreementRoutes);
router.use(`${apiVersion}/stamp-paper-options`, stampPaperRoutes);
router.use(`${apiVersion}/orders`, orderRoutes);
router.use(`${apiVersion}/payments`, paymentRoutes);
router.use(`${apiVersion}/documents`, documentRoutes);

export default router;
