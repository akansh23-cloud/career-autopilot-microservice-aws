/* ============================================================================
   Shared worker runner — every worker process is the same shape:
   connect Mongo → subscribe handlers on an in-process bus → poll the
   transactional outbox (collection `platform_outbox_events`) and dispatch.

   This keeps workers honest strangler-style: the synchronous request paths in
   the services remain authoritative; workers consume ADDITIVE domain events
   and can be killed at any time without breaking a user-facing feature.
   When the platform later moves to SNS/Kafka/NATS, only this runner changes —
   worker handlers keep the same (event) => Promise signature.
   ============================================================================ */
import { InMemoryEventBus, MongoOutbox, OutboxPoller } from './index.js';

/**
 * @param {object} opts
 * @param {string} opts.workerName
 * @param {{[eventName: string]: (payload: object, event: object) => any}} opts.handlers
 * @param {object} opts.db legacy-compat db module (dbEnabled/connectDB/mongooseInstance)
 * @param {object} [opts.logger]
 * @param {number} [opts.intervalMs]
 * @param {Array<{everyMs: number, run: () => Promise<any>, name?: string}>} [opts.periodic]
 *        interval jobs (e.g. cleanup sweeps) that run alongside event handling
 */
export async function runWorker({ workerName, handlers = {}, db, logger = console, intervalMs = 1500, periodic = [] }) {
  const log = {
    info: (m, x) => logger.info?.(`[${workerName}] ${m}`, x),
    warn: (m, x) => logger.warn?.(`[${workerName}] ${m}`, x),
    error: (m, x) => logger.error?.(`[${workerName}] ${m}`, x),
  };

  const timers = [];
  for (const job of periodic) {
    const run = () => Promise.resolve(job.run()).catch((e) => log.error(`periodic ${job.name || 'job'} failed`, { message: e.message }));
    timers.push(setInterval(run, job.everyMs));
    run(); // fire once at boot so sweeps don't wait a full interval
  }

  if (!db?.dbEnabled?.()) {
    log.warn('MONGODB_URI not set — outbox consumption disabled; running periodic jobs only (degraded mode)');
    return { stop: () => timers.forEach(clearInterval) };
  }

  await db.connectDB();
  const bus = new InMemoryEventBus();
  for (const [name, fn] of Object.entries(handlers)) {
    bus.subscribe(name, async (event) => {
      try {
        await fn(event.payload, event);
        log.info(`handled ${name}`, { eventId: event.payload?.eventId });
      } catch (e) {
        log.error(`handler ${name} failed`, { eventId: event.payload?.eventId, message: e.message });
        throw e; // let the poller mark the outbox doc failed for retry visibility
      }
    });
  }

  const outbox = new MongoOutbox({ mongoose: db.mongooseInstance?.() });
  const poller = new OutboxPoller({ outbox, bus, intervalMs, logger: log });
  poller.start();
  log.info('worker started', { events: Object.keys(handlers), periodic: periodic.length });

  const stop = () => { poller.stop(); timers.forEach(clearInterval); };
  process.on('SIGTERM', stop);
  process.on('SIGINT', stop);
  return { stop, bus, outbox, poller };
}
