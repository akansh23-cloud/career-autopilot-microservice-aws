/* Operator-facing notification routes (additive; internal).

   The monolith has NO notification HTTP routes (delivery has always been an
   async outbox consumer), so this service intentionally exposes only an
   outbox/delivery HEALTH surface — not fabricated product endpoints. Guarded by
   an optional shared secret (INTERNAL_API_TOKEN → x-internal-token); open in dev. */
import { notificationHealth, deadLetters } from '../../domain/outboxHealth.js';

function internalGuard(req, res, next) {
  const required = process.env.INTERNAL_API_TOKEN || '';
  if (!required) return next();
  const got = req.get('x-internal-token') || '';
  if (got && got === required) return next();
  return res.status(401).json({ error: 'internal_auth_required', message: 'Missing or invalid x-internal-token.' });
}

export function registerNotificationRoutes(app) {
  app.get('/internal/notifications/health', internalGuard, async (req, res) => {
    res.json(await notificationHealth());
  });

  app.get('/internal/notifications/dead-letter', internalGuard, async (req, res) => {
    const limit = Number(req.query.limit || 50);
    res.json({ ok: true, deadLetter: await deadLetters(Number.isFinite(limit) ? limit : 50) });
  });
}
