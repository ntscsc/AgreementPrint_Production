/**
 * Admin Agreement Type Routes
 * Admin-only routes for agreement type management
 */

import { Router } from 'express';
import { AdminAgreementTypeController } from '../controllers/admin-agreement-type.controller';
import { requireAdminAccess } from '../middleware/admin-auth.middleware';
import { validate } from '../middleware/validate.middleware';
import {
  createAgreementTypeSchema,
  updateAgreementTypeSchema,
  getAgreementTypeSchema,
  deleteAgreementTypeSchema,
} from '../validators/agreement-type.validator';

const router = Router();
const adminAgreementTypeController = new AdminAgreementTypeController();

// All routes require admin authentication
router.use(requireAdminAccess);

/**
 * GET /api/v1/admin/agreement-types
 * Get all agreement types
 */
router.get('/', adminAgreementTypeController.getAllAgreementTypes);

/**
 * GET /api/v1/admin/agreement-types/:id
 * Get agreement type by ID
 */
router.get(
  '/:id',
  validate(getAgreementTypeSchema),
  adminAgreementTypeController.getAgreementTypeById,
);

/**
 * POST /api/v1/admin/agreement-types
 * Create a new agreement type
 */
router.post(
  '/',
  validate(createAgreementTypeSchema),
  adminAgreementTypeController.createAgreementType,
);

/**
 * PATCH /api/v1/admin/agreement-types/:id
 * Update agreement type
 */
router.patch(
  '/:id',
  validate(updateAgreementTypeSchema),
  adminAgreementTypeController.updateAgreementType,
);

/**
 * DELETE /api/v1/admin/agreement-types/:id
 * Delete agreement type
 */
router.delete(
  '/:id',
  validate(deleteAgreementTypeSchema),
  adminAgreementTypeController.deleteAgreementType,
);

export default router;
