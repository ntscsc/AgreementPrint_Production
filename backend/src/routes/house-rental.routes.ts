/**
 * House Rental Agreement Routes
 * Customer-facing routes for house rental agreement management
 */

import { Router } from 'express';
import { HouseRentalController } from '../controllers/house-rental.controller';
import { requireCustomerAuth } from '../middleware/auth.middleware';
import { validate } from '../middleware/validate.middleware';
import {
  createHouseRentalSchema,
  updateHouseRentalSchema,
  getHouseRentalSchema,
  completeHouseRentalSchema,
} from '../validators/house-rental.validator';

const router = Router();
const houseRentalController = new HouseRentalController();

// All routes require customer authentication
router.use(requireCustomerAuth);

/**
 * POST /api/v1/agreements/house-rental
 * Create a new house rental agreement draft
 */
router.post(
  '/',
  validate(createHouseRentalSchema),
  houseRentalController.createHouseRentalAgreement,
);

/**
 * GET /api/v1/agreements/house-rental/:agreementId
 * Get house rental agreement by ID
 */
router.get(
  '/:agreementId',
  validate(getHouseRentalSchema),
  houseRentalController.getHouseRentalAgreement,
);

/**
 * PATCH /api/v1/agreements/house-rental/:agreementId
 * Update house rental agreement details
 */
router.patch(
  '/:agreementId',
  validate(updateHouseRentalSchema),
  houseRentalController.updateHouseRentalAgreement,
);

/**
 * POST /api/v1/agreements/house-rental/:agreementId/complete
 * Complete/submit house rental agreement
 */
router.post(
  '/:agreementId/complete',
  validate(completeHouseRentalSchema),
  houseRentalController.completeHouseRentalAgreement,
);

export default router;
