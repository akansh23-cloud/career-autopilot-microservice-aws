/* ============================================================================
   notification-service — delivery idempotency guard.

   The event backbone is at-least-once: `OutboxPoller.markFailed` puts a doc
   back to `pending` for retry, and `runWorker` has NO dedupe — so without a
   guard a redelivered event would notify twice. This module adds exactly that
   guard, shared by the service and the worker so there is ONE implementation.

   Collection: `notification_deliveries`
   Unique index: { worker: 1, eventId: 1 }  ← the dedupe key
   Status:       processing | delivered | dead_letter
   Behavior:
     - First time: claim (insert) → run delivery → mark `delivered`.
     - Redelivery after success: duplicate-key → status `delivered` → SKIP.
     - Redelivery while/after failure: re-run delivery (the delivery target is
       itself idempotent-friendly: a log line + a webhook POST). attempts is
       incremented; once it exceeds maxAttempts the row is parked as
       `dead_letter` and delivery stops (operator-visible via the health route).
     - No DB (dev / MONGODB_URI unset): no store available, so we deliver
       best-effort without dedupe (at-least-once) and label the result noStore.

   Exactly-once is impossible without distributed transactions; this gives
   strong de-duplication for the common success path plus a bounded,
   observable dead-letter path — which is what the migration requires.
   ============================================================================ */
import { db } from '@career-autopilot/legacy-compat';

export const NOTIFICATION_DELIVERIES_COLLECTION = 'notification_deliveries';
const DEFAULT_MAX_ATTEMPTS = Number(process.env.NOTIFICATION_MAX_ATTEMPTS || 8);

let _model = null;
export function deliveryModel() {
  if (!db.dbEnabled?.()) return null;
  const mongoose = db.mongooseInstance?.();
  if (!mongoose) return null;
  if (_model && _model.db) return _model;
  const { Schema } = mongoose;
  _model = mongoose.models.NotificationDelivery || mongoose.model(
    'NotificationDelivery',
    new Schema({
      worker: { type: String, required: true },
      eventId: { type: String, required: true },
      eventName: { type: String, default: '' },
      status: { type: String, enum: ['processing', 'delivered', 'dead_letter'], default: 'processing', index: true },
      attempts: { type: Number, default: 0 },
      lastError: { type: String, default: '' },
      createdAt: { type: Date, default: Date.now },
      updatedAt: { type: Date, default: Date.now },
    }, { collection: NOTIFICATION_DELIVERIES_COLLECTION })
      .index({ worker: 1, eventId: 1 }, { unique: true }),
  );
  return _model;
}

/**
 * Run `runDelivery` at most once per (worker, eventId).
 * @returns {Promise<{delivered:boolean, deduped:boolean, deadLetter?:boolean, noStore?:boolean}>}
 * Throws only to signal the poller that the outbox doc should be retried
 * (i.e. a genuine delivery failure that has not yet hit the dead-letter cap).
 */
export async function withIdempotency({ worker, eventId, eventName = '', maxAttempts = DEFAULT_MAX_ATTEMPTS }, runDelivery) {
  const M = deliveryModel();

  // No persistence available → cannot dedupe; honor at-least-once, best-effort.
  if (!M || !eventId) {
    await runDelivery();
    return { delivered: true, deduped: false, noStore: true };
  }

  let claim;
  try {
    claim = await M.create({ worker, eventId, eventName, status: 'processing', attempts: 1 });
  } catch (err) {
    if (err && err.code === 11000) {
      const existing = await M.findOne({ worker, eventId });
      if (!existing) throw err;
      if (existing.status === 'delivered') return { delivered: true, deduped: true };
      if (existing.status === 'dead_letter') return { delivered: false, deduped: true, deadLetter: true };
      // Was left 'processing' (prior crash/failure) — retry under the cap.
      existing.attempts += 1;
      existing.updatedAt = new Date();
      if (existing.attempts > maxAttempts) {
        existing.status = 'dead_letter';
        await existing.save();
        return { delivered: false, deduped: true, deadLetter: true };
      }
      await existing.save();
      claim = existing;
    } else {
      // Unexpected store error — don't drop the notification; deliver best-effort.
      await runDelivery();
      return { delivered: true, deduped: false, noStore: true };
    }
  }

  try {
    await runDelivery();
    claim.status = 'delivered';
    claim.updatedAt = new Date();
    await claim.save();
    return { delivered: true, deduped: false };
  } catch (err) {
    claim.lastError = String((err && err.message) || err).slice(0, 500);
    claim.status = (claim.attempts || 1) >= maxAttempts ? 'dead_letter' : 'processing';
    claim.updatedAt = new Date();
    await claim.save();
    if (claim.status === 'dead_letter') {
      // Parked — do NOT rethrow, so the outbox doc is marked published and the
      // poller stops retrying. The failure is observable via the health route.
      return { delivered: false, deduped: false, deadLetter: true };
    }
    throw err; // under the cap → let the poller retry the outbox doc
  }
}
