/* Outbox + delivery health for the operator-facing health route. Reads counts
   from the transactional outbox (platform_outbox_events) and the notification
   idempotency ledger (notification_deliveries). Never throws. */
import { db } from '@career-autopilot/legacy-compat';
import { deliveryModel, NOTIFICATION_DELIVERIES_COLLECTION } from './idempotency.js';
import { HANDLED_EVENTS } from './deliveryService.js';

const OUTBOX_COLLECTION = 'platform_outbox_events';

async function countBy(collectionName, field, values) {
  const mongoose = db.mongooseInstance?.();
  if (!mongoose) return null;
  const coll = mongoose.connection.collection(collectionName);
  const out = {};
  await Promise.all(values.map(async (v) => { out[v] = await coll.countDocuments({ [field]: v }).catch(() => 0); }));
  return out;
}

export async function notificationHealth() {
  const dbEnabled = !!db.dbEnabled?.();
  const base = {
    ok: true,
    dbEnabled,
    handledEvents: HANDLED_EVENTS,
    webhookConfigured: !!process.env.NOTIFY_WEBHOOK_URL,
    collections: { outbox: OUTBOX_COLLECTION, deliveries: NOTIFICATION_DELIVERIES_COLLECTION },
  };
  if (!dbEnabled) {
    return { ...base, degraded: true, note: 'MONGODB_URI not set — outbox consumption disabled; deliveries are best-effort without dedupe.' };
  }
  try {
    await db.connectDB();
    deliveryModel(); // ensure the model/index is registered
    const [outbox, deliveries] = await Promise.all([
      countBy(OUTBOX_COLLECTION, 'status', ['pending', 'publishing', 'published', 'failed']),
      countBy(NOTIFICATION_DELIVERIES_COLLECTION, 'status', ['processing', 'delivered', 'dead_letter']),
    ]);
    return { ...base, outbox, deliveries };
  } catch (e) {
    return { ...base, degraded: true, error: String(e.message || e).slice(0, 200) };
  }
}

export async function deadLetters(limit = 50) {
  const M = deliveryModel();
  if (!M) return [];
  try {
    const rows = await M.find({ status: 'dead_letter' }).sort({ updatedAt: -1 }).limit(Math.min(200, limit)).lean();
    return rows.map((r) => ({ worker: r.worker, eventId: r.eventId, eventName: r.eventName, attempts: r.attempts, lastError: r.lastError, updatedAt: r.updatedAt }));
  } catch { return []; }
}
