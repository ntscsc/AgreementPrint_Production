/**
 * Lease Agreement Routes
 * Customer-facing routes for lease agreement management
 */

import { Router } from 'express';
import { LeaseController } from '../controllers/lease.controller';
import { requireCustomerAuth } from '../middleware/auth.middleware';
import { validate } from '../middleware/validate.middleware';
import {
  createLeaseSchema,
  updateLeaseSchema,
  getLeaseSchema,
  completeLeaseSchema,
} from '../validators/lease.validator';

const router = Router();
const leaseController = new LeaseController();

// All routes require customer authentication
router.use(requireCustomerAuth);

/**
 * POST /api/v1/agreements/lease
 * Create a new lease agreement draft
 */
router.post('/', validate(createLeaseSchema), leaseController.createLeaseAgreement);

/**
 * GET /api/v1/agreements/lease/:agreementId
 * Get lease agreement by ID
 */
router.get('/:agreementId', validate(getLeaseSchema), leaseController.getLeaseAgreement);

/**
 * PATCH /api/v1/agreements/lease/:agreementId
 * Update lease agreement details
 */
router.patch('/:agreementId', validate(updateLeaseSchema), leaseController.updateLeaseAgreement);

/**
 * POST /api/v1/agreements/lease/:agreementId/complete
 * Complete/submit lease agreement
 */
router.post(
  '/:agreementId/complete',
  validate(completeLeaseSchema),
  leaseController.completeLeaseAgreement,
);

export default router;
