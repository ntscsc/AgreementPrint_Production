import { Router } from 'express';
import { healthCheck, readinessCheck } from '../controllers/health.controller';

const router = Router();

// GET /api/v1/health  - liveness (always 200 while the process serves requests)
router.get('/health', healthCheck);

// GET /api/v1/health/ready - readiness (503 when the database is unreachable)
router.get('/health/ready', readinessCheck);

export default router;
