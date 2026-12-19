/**
 * Admin Agreement Template Routes
 * Admin-only routes for agreement template management
 */

import { Router } from 'express';
import { AdminAgreementTemplateController } from '../controllers/admin-agreement-template.controller';
import { requireAdminAccess } from '../middleware/admin-auth.middleware';
import { validate } from '../middleware/validate.middleware';
import {
  createAgreementTemplateSchema,
  updateAgreementTemplateSchema,
  getTemplatesByAgreementTypeSchema,
  getTemplateSchema,
  deleteTemplateSchema,
} from '../validators/agreement-template.validator';

const router = Router();
const adminTemplateController = new AdminAgreementTemplateController();

// All routes require admin authentication
router.use(requireAdminAccess);

/**
 * GET /api/v1/admin/agreement-types/:agreementTypeId/templates
 * Get all templates for an agreement type
 */
router.get(
  '/agreement-types/:agreementTypeId/templates',
  validate(getTemplatesByAgreementTypeSchema),
  adminTemplateController.getTemplatesByAgreementType,
);

/**
 * POST /api/v1/admin/agreement-types/:agreementTypeId/templates
 * Create a new template
 */
router.post(
  '/agreement-types/:agreementTypeId/templates',
  validate(createAgreementTemplateSchema),
  adminTemplateController.createTemplate,
);

/**
 * GET /api/v1/admin/templates/:id
 * Get template by ID
 */
router.get('/templates/:id', validate(getTemplateSchema), adminTemplateController.getTemplateById);

/**
 * PATCH /api/v1/admin/templates/:id
 * Update template
 */
router.patch(
  '/templates/:id',
  validate(updateAgreementTemplateSchema),
  adminTemplateController.updateTemplate,
);

/**
 * DELETE /api/v1/admin/templates/:id
 * Delete template
 */
router.delete(
  '/templates/:id',
  validate(deleteTemplateSchema),
  adminTemplateController.deleteTemplate,
);

export default router;
