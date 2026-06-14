/* ============================================================================
   @career-autopilot/event-bus

   A small, transport-agnostic event backbone:

   - `EventBus` interface: publish(event), subscribe(name|'*', handler).
   - `InMemoryEventBus`: dev/test, single-process.
   - `MongoOutbox`: transactional-outbox implementation backed by the existing
     MongoDB (no new infra needed in docker-compose). Services write domain
     state, then `outbox.enqueue(event)`; the `OutboxPoller` (run inside
     workers or a dedicated publisher) claims, dispatches and marks events
     published. At-least-once delivery — handlers must be idempotent.

   The interface maps 1:1 onto SNS/SQS, Kafka, NATS or RabbitMQ later: only a
   new transport class is required; services and workers do not change.

   IMPORTANT MIGRATION RULE: events are ADDITIVE. No critical user flow may
   depend on an event being delivered (see docs/adr/0004-event-backbone.md).
   ============================================================================ */

export class InMemoryEventBus {
  constructor() { this.handlers = new Map(); }
  subscribe(name, handler) {
    const list = this.handlers.get(name) || [];
    list.push(handler);
    this.handlers.set(name, list);
    return () => this.handlers.set(name, (this.handlers.get(name) || []).filter((h) => h !== handler));
  }
  async publish(event) {
    const targets = [...(this.handlers.get(event.name) || []), ...(this.handlers.get('*') || [])];
    for (const h of targets) {
      try { await h(event); } catch (e) { /* handlers are isolated */ console.error('event handler failed', event.name, e.message); }
    }
  }
}

const OUTBOX_COLLECTION = 'platform_outbox_events';

/**
 * Transactional outbox on the existing MongoDB.
 * @param {object} deps  { mongoose } — an already-configured mongoose instance
 *                       (services pass the one from @career-autopilot/legacy-compat's db
 *                       via their repository layer so there is a single pool).
 */
export class MongoOutbox {
  constructor({ mongoose }) {
    this.mongoose = mongoose;
    const { Schema } = mongoose;
    this.Model = mongoose.models.PlatformOutboxEvent || mongoose.model('PlatformOutboxEvent', new Schema({
      name: { type: String, index: true },
      payload: Schema.Types.Mixed,
      status: { type: String, enum: ['pending', 'publishing', 'published', 'failed'], default: 'pending', index: true },
      attempts: { type: Number, default: 0 },
      lastError: String,
      createdAt: { type: Date, default: Date.now, index: true },
      publishedAt: Date,
    }, { collection: OUTBOX_COLLECTION }));
  }

  /** Write an event row. Call in the same logical unit of work as the domain write. */
  async enqueue(event) {
    return this.Model.create({ name: event.name, payload: event.payload, status: 'pending' });
  }

  /** Claim up to `limit` pending events (atomic per-document claim). */
  async claim(limit = 20) {
    const claimed = [];
    for (let i = 0; i < limit; i++) {
      const doc = await this.Model.findOneAndUpdate(
        { status: 'pending' },
        { $set: { status: 'publishing' }, $inc: { attempts: 1 } },
        { sort: { createdAt: 1 }, new: true },
      );
      if (!doc) break;
      claimed.push(doc);
    }
    return claimed;
  }

  async markPublished(doc) {
    doc.status = 'published';
    doc.publishedAt = new Date();
    await doc.save();
  }

  async markFailed(doc, err, { maxAttempts = 8 } = {}) {
    doc.lastError = String(err && err.message || err).slice(0, 500);
    doc.status = doc.attempts >= maxAttempts ? 'failed' : 'pending';
    await doc.save();
  }
}

/**
 * Polls the outbox and dispatches each claimed event to a bus.
 * Used by workers (one poller per worker process is fine — claims are atomic).
 */
export class OutboxPoller {
  constructor({ outbox, bus, intervalMs = 1500, batch = 20, logger = console }) {
    Object.assign(this, { outbox, bus, intervalMs, batch, logger });
    this._timer = null;
    this._running = false;
  }
  start() {
    if (this._timer) return;
    this._timer = setInterval(() => this.tick().catch((e) => this.logger.error('outbox tick failed', e.message)), this.intervalMs);
    this.logger.info?.('outbox poller started', { intervalMs: this.intervalMs });
  }
  stop() { clearInterval(this._timer); this._timer = null; }
  async tick() {
    if (this._running) return;
    this._running = true;
    try {
      const events = await this.outbox.claim(this.batch);
      for (const doc of events) {
        try {
          await this.bus.publish({ name: doc.name, payload: doc.payload });
          await this.outbox.markPublished(doc);
        } catch (e) {
          await this.outbox.markFailed(doc, e);
        }
      }
    } finally {
      this._running = false;
    }
  }
}

/* Fire-and-forget helper for services: never let event plumbing break the
   request path. Domain write succeeds → respond to user → best-effort enqueue. */
export async function safeEnqueue(outbox, event, logger = console) {
  try {
    if (outbox) await outbox.enqueue(event);
  } catch (e) {
    logger.warn?.('outbox enqueue failed (non-fatal)', { event: event?.name, message: e.message });
  }
}
export { runWorker } from './workerRunner.js';
