/**
 * Customer Routes
 * Routes for customer profile and account management
 */

import { Router } from 'express';
import { CustomerController } from '../controllers/customer.controller';
import { validate } from '../middleware/validate.middleware';
import { requireCustomerAuth } from '../middleware/auth.middleware';
import { updateProfileSchema } from '../validators/customer.validator';

const router = Router();
const customerController = new CustomerController();

// All customer routes require authentication
router.use(requireCustomerAuth);

// Customer profile routes
router.get('/profile', customerController.getProfile);

router.patch('/profile', validate(updateProfileSchema), customerController.updateProfile);

// Customer account management
router.post('/account/deactivate', customerController.deactivateAccount);

export default router;
