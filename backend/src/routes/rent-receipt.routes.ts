import { Router } from 'express';
import { requireCustomerAuth } from '../middleware/auth.middleware';
import { createRateLimiter } from '../middleware/rate-limit.middleware';
import {
  downloadReceipts,
  generateReceipts,
  listReceiptAgreements,
  listReceipts,
  previewReceipts,
} from '../controllers/rent-receipt.controller';
const router = Router();
router.use(requireCustomerAuth);
router.use((_req, res, next) => {
  res.setHeader('Cache-Control', 'private, no-store');
  next();
});
const renderingLimit = createRateLimiter({
  name: 'rent-receipt-render',
  windowMs: 60000,
  max: 20,
  keyGenerator: (req) => req.customer!.id,
}).middleware();
router.get('/agreements', listReceiptAgreements);
router.get('/', listReceipts);
router.post('/', renderingLimit, generateReceipts);
router.get('/:id/preview', renderingLimit, previewReceipts);
router.get('/:id/pdf', renderingLimit, downloadReceipts);
export default router;
