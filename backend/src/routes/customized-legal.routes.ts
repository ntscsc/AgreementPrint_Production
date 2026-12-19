/**
 * Customized Legal Agreement Routes
 * Customer-facing routes for customized legal agreement management with file upload
 */

import { Router } from 'express';
import { CustomizedLegalController } from '../controllers/customized-legal.controller';
import { requireCustomerAuth } from '../middleware/auth.middleware';
import { validate } from '../middleware/validate.middleware';
import { uploadSingleDocument } from '../middleware/upload.middleware';
import {
  createCustomizedLegalSchema,
  updateCustomizedLegalSchema,
  getCustomizedLegalSchema,
  completeCustomizedLegalSchema,
  getDocumentSchema,
} from '../validators/customized-legal.validator';

const router = Router();
const customizedLegalController = new CustomizedLegalController();

// All routes require customer authentication
router.use(requireCustomerAuth);

/**
 * POST /api/v1/agreements/customized-legal
 * Create a new customized legal agreement with document upload
 */
router.post(
  '/',
  uploadSingleDocument,
  validate(createCustomizedLegalSchema),
  customizedLegalController.createCustomizedLegalAgreement,
);

/**
 * GET /api/v1/agreements/customized-legal/:agreementId
 * Get customized legal agreement by ID
 */
router.get(
  '/:agreementId',
  validate(getCustomizedLegalSchema),
  customizedLegalController.getCustomizedLegalAgreement,
);

/**
 * PATCH /api/v1/agreements/customized-legal/:agreementId
 * Update customized legal agreement (replace document and/or description)
 */
router.patch(
  '/:agreementId',
  uploadSingleDocument,
  validate(updateCustomizedLegalSchema),
  customizedLegalController.updateCustomizedLegalAgreement,
);

/**
 * POST /api/v1/agreements/customized-legal/:agreementId/complete
 * Complete/submit customized legal agreement
 */
router.post(
  '/:agreementId/complete',
  validate(completeCustomizedLegalSchema),
  customizedLegalController.completeCustomizedLegalAgreement,
);

/**
 * GET /api/v1/documents/:documentId/download
 * Download document file (with ownership verification)
 */
router.get(
  '/documents/:documentId/download',
  validate(getDocumentSchema),
  customizedLegalController.downloadDocument,
);

export default router;
