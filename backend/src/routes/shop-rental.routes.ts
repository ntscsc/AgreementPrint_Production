/**
 * Shop Rental Agreement Routes
 * Customer-facing routes for shop rental agreement management
 */

import { Router } from 'express';
import { ShopRentalController } from '../controllers/shop-rental.controller';
import { requireCustomerAuth } from '../middleware/auth.middleware';
import { validate } from '../middleware/validate.middleware';
import {
  createShopRentalSchema,
  updateShopRentalSchema,
  getShopRentalSchema,
  completeShopRentalSchema,
} from '../validators/shop-rental.validator';

const router = Router();
const shopRentalController = new ShopRentalController();

// All routes require customer authentication
router.use(requireCustomerAuth);

/**
 * POST /api/v1/agreements/shop-rental
 * Create a new shop rental agreement draft
 */
router.post('/', validate(createShopRentalSchema), shopRentalController.createShopRentalAgreement);

/**
 * GET /api/v1/agreements/shop-rental/:agreementId
 * Get shop rental agreement by ID
 */
router.get(
  '/:agreementId',
  validate(getShopRentalSchema),
  shopRentalController.getShopRentalAgreement,
);

/**
 * PATCH /api/v1/agreements/shop-rental/:agreementId
 * Update shop rental agreement details
 */
router.patch(
  '/:agreementId',
  validate(updateShopRentalSchema),
  shopRentalController.updateShopRentalAgreement,
);

/**
 * POST /api/v1/agreements/shop-rental/:agreementId/complete
 * Complete/submit shop rental agreement
 */
router.post(
  '/:agreementId/complete',
  validate(completeShopRentalSchema),
  shopRentalController.completeShopRentalAgreement,
);

export default router;
