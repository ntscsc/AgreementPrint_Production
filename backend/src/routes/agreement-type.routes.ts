/**
 * Agreement Type Routes (Customer-facing)
 * Public/customer routes for agreement type retrieval
 */

import { Router } from 'express';
import { AgreementTypeController } from '../controllers/agreement-type.controller';

const router = Router();
const agreementTypeController = new AgreementTypeController();

/**
 * GET /api/v1/agreement-types
 * Get all active agreement types (public/customer access)
 */
router.get('/', agreementTypeController.getActiveAgreementTypes);

export default router;
