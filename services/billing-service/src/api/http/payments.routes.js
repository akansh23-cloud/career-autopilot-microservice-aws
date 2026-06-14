/* ============================================================================
   /api/payments/* — handler bodies moved VERBATIM from
   legacy/monolith/server.js (~lines 4017–4105). Paths, response shapes and
   status codes are unchanged.

   Webhook note: '/api/payments/webhook' is registered as a raw-body path in
   app.js (same as monolith line 97), so the HMAC is computed over the exact
   bytes Razorpay sent. The BFF streams bodies without parsing, so the bytes
   survive the proxy hop intact (covered by apps/bff/test/bff.test.js).
   ============================================================================ */
import crypto from 'crypto';
import { requireAuth } from '@career-autopilot/auth-sdk';
import { validateBody, createOrderSchema, verifyPaymentSchema } from '@career-autopilot/validation';
import { makeEvent } from '@career-autopilot/contracts';
import { safeEnqueue } from '@career-autopilot/event-bus';
import {
  PLAN_AMOUNTS, RZP_ID, RZP_SECRET, rzpConfigured, rzpCreateOrder,
} from '../../infrastructure/clients/razorpayClient.js';
import * as repo from '../../infrastructure/repositories/subscriptionRepository.js';

export function registerPaymentRoutes(app, { outbox = null } = {}) {
  app.post('/api/payments/create-order', requireAuth, validateBody(createOrderSchema), async (req, res) => {
    try {
      if (repo.isAdminEmail(req.user && req.user.email)) {
        return res.status(400).json({ ok: false, error: 'admin_full_access', message: 'This account has admin full access. Payment is not required.' });
      }
      const planId = String(req.body?.planId || '').toLowerCase();
      if (!PLAN_AMOUNTS[planId]) return res.status(400).json({ ok: false, error: 'invalid_plan', message: 'Unknown plan.' });
      if (!rzpConfigured()) return res.status(503).json({ ok: false, error: 'gateway_not_configured', message: 'Payment gateway is not configured. Add Razorpay environment variables.' });
      const amount = PLAN_AMOUNTS[planId]; // backend-trusted amount
      const order = await rzpCreateOrder(amount, `ca_${planId}_${Date.now()}`);
      repo.recordOrder(req.user, { orderId: order.id, planId, amount });
      res.json({ ok: true, keyId: RZP_ID(), order: { id: order.id, amount: order.amount, currency: order.currency }, planId });
    } catch (e) {
      res.status(502).json({ ok: false, error: 'order_failed', message: 'Could not create the payment order. Please try again.' });
    }
  });

  app.post('/api/payments/verify', requireAuth, validateBody(verifyPaymentSchema), (req, res) => {
    try {
      const { razorpay_order_id, razorpay_payment_id, razorpay_signature, planId } = req.body || {};
      if (!rzpConfigured()) return res.status(503).json({ ok: false, error: 'gateway_not_configured' });
      if (!razorpay_order_id || !razorpay_payment_id || !razorpay_signature || !PLAN_AMOUNTS[planId]) {
        return res.status(400).json({ ok: false, error: 'missing_fields' });
      }
      const expected = crypto.createHmac('sha256', RZP_SECRET()).update(`${razorpay_order_id}|${razorpay_payment_id}`).digest('hex');
      const a = Buffer.from(expected); const b = Buffer.from(String(razorpay_signature));
      const valid = a.length === b.length && crypto.timingSafeEqual(a, b);
      if (!valid) return res.status(400).json({ ok: false, error: 'invalid_signature', message: 'Payment could not be verified.' });
      const rec = repo.saveSubscription(req.user, {
        planId, paymentId: razorpay_payment_id, orderId: razorpay_order_id,
        amount: PLAN_AMOUNTS[planId], status: 'active', source: 'razorpay',
      });
      try {
        safeEnqueue(outbox, makeEvent('PaymentSucceeded', {
          userId: req.user?.id ? String(req.user.id) : undefined,
          email: req.user?.email || undefined,
          planId, amount: PLAN_AMOUNTS[planId], paymentId: razorpay_payment_id, orderId: razorpay_order_id,
        }));
        safeEnqueue(outbox, makeEvent('PlanChanged', {
          userId: req.user?.id ? String(req.user.id) : undefined,
          email: req.user?.email || undefined,
          planId, source: 'razorpay',
        }));
      } catch { /* event plumbing must never break payment verification */ }
      res.json({ ok: true, planId: rec.planId, status: rec.status, paymentId: rec.paymentId, orderId: rec.orderId, expiresAt: rec.expiresAt });
    } catch (e) {
      res.status(500).json({ ok: false, error: 'verify_failed', message: 'Verification error.' });
    }
  });

  app.post('/api/payments/webhook', (req, res) => {
    try {
      const secret = process.env.RAZORPAY_WEBHOOK_SECRET || '';
      const signature = req.headers['x-razorpay-signature'];
      const raw = Buffer.isBuffer(req.body) ? req.body : Buffer.from(JSON.stringify(req.body || {}));
      if (!secret) return res.status(503).json({ ok: false, error: 'webhook_not_configured' });
      const expected = crypto.createHmac('sha256', secret).update(raw).digest('hex');
      const a = Buffer.from(expected); const b = Buffer.from(String(signature || ''));
      if (!(a.length === b.length && crypto.timingSafeEqual(a, b))) return res.status(400).json({ ok: false, error: 'invalid_signature' });
      const evt = JSON.parse(raw.toString('utf8'));
      const entity = evt?.payload?.payment?.entity;
      if (entity && (evt.event === 'payment.captured' || evt.event === 'order.paid')) {
        const amount = entity.amount;
        const planId = amount >= PLAN_AMOUNTS.premium ? 'premium' : 'pro';
        const email = entity.email || (entity.notes && entity.notes.email) || null;
        if (email) {
          repo.saveSubscription({ email }, { planId, paymentId: entity.id, orderId: entity.order_id, amount, status: 'active', source: 'razorpay' });
          try {
            safeEnqueue(outbox, makeEvent('PaymentSucceeded', { email, planId, amount, paymentId: entity.id, orderId: entity.order_id }));
          } catch { /* never fail the webhook ack over event plumbing */ }
        }
      }
      res.json({ ok: true });
    } catch (e) {
      res.status(400).json({ ok: false, error: 'webhook_error' });
    }
  });

  app.get('/api/payments/subscription-status', requireAuth, (req, res) => {
    const s = repo.getSubscription(req.user);
    const email = (req.user && req.user.email) || '';
    const role = repo.getUserRole(email, s.planId);
    const isAdmin = role === 'admin';
    const effectivePlan = repo.effectivePlan(role, s.planId);
    res.json({
      ok: true,
      email,
      planId: s.planId,
      status: isAdmin ? 'active' : s.status,
      source: isAdmin ? 'admin' : (s.source || 'default'),
      expiresAt: isAdmin ? null : (s.expiresAt || null),
      paymentId: s.paymentId || null,
      orderId: s.orderId || null,
      gatewayConfigured: rzpConfigured(),
      role, isAdmin, effectivePlan,
      limits: repo.limitsForRole(role, s.planId),
      features: repo.featuresForRole(role, s.planId),
    });
  });
}
