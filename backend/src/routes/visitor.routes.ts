import { Router } from 'express';
import { z } from 'zod';
import config from '../config/env';
import { createRateLimiter } from '../middleware/rate-limit.middleware';
import { anonymousHash, recordVisitor } from '../services/visitor.service';

const router = Router();
const limit = createRateLimiter({
  name: 'visitors',
  windowMs: 60_000,
  max: 30,
  maxKeys: 10000,
});
const bodySchema = z.object({ visitorId: z.string().uuid(), path: z.string().max(300) }).strict();
const bots =
  /bot|crawler|spider|slurp|headless|lighthouse|uptime|monitor|pingdom|curl|wget|python|facebookexternalhit/i;

router.post('/visit', async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const body = bodySchema.safeParse(req.body);
  const origin = req.get('origin');
  if (!body.success || !origin || !config.allowedOrigins.includes(origin)) {
    res.sendStatus(400);
    return;
  }
  const path = body.data.path;
  // Only pages actually rendered by the public/customer SPA can submit analytics.
  if (
    !(path === '/' || /^\/customer(?:\/|$)/.test(path)) ||
    /[?#\\]/.test(path) ||
    Array.from(path).some((char) => char.charCodeAt(0) <= 32) ||
    !req.get('user-agent') ||
    bots.test(req.get('user-agent') || '')
  ) {
    res.sendStatus(204);
    return;
  }
  try {
    // Transient keyed IP digest only; no IP, UA, path or fingerprint is stored in PostgreSQL.
    limit.hit(anonymousHash(req.ip || 'unknown'));
    await recordVisitor(body.data.visitorId);
    res.sendStatus(204);
  } catch {
    // Analytics never enters customer, auth, ordering or payment error handling.
    res.sendStatus(503);
  }
});

export default router;
