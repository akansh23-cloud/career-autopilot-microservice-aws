/* Build the runWorker-compatible handlers map: each deliverer wrapped with the
   shared idempotency guard, keyed by (worker, eventId). The worker imports THIS
   so service and worker share one delivery + dedupe implementation. */
import { deliverers, HANDLED_EVENTS } from './deliveryService.js';
import { withIdempotency } from './idempotency.js';

export const DEFAULT_WORKER = 'notification-worker';

export function buildNotificationHandlers({ worker = DEFAULT_WORKER } = {}) {
  const handlers = {};
  for (const [name, fn] of Object.entries(deliverers)) {
    handlers[name] = async (payload, event) => {
      const eventId = (payload && payload.eventId) || (event && event.payload && event.payload.eventId) || '';
      await withIdempotency({ worker, eventId, eventName: name }, () => fn(payload || {}));
    };
  }
  return handlers;
}

export { HANDLED_EVENTS };
