/* notification-worker — consumes notification-worthy domain events from the
   transactional outbox and delivers them.

   Delivery logic + the (worker,eventId) idempotency guard now live in
   notification-service (@career-autopilot/notification-service/domain) and are
   imported here so the service and worker share ONE implementation — they can
   never drift. The worker process is still just: connect Mongo → subscribe the
   handlers → poll the outbox (runWorker). The synchronous request paths never
   wait on this worker, and events are additive (safe to kill at any time). */
import { runWorker } from '@career-autopilot/event-bus';
import { db } from '@career-autopilot/legacy-compat';
import { logger } from '@career-autopilot/logger';
import { buildNotificationHandlers, DEFAULT_WORKER } from '@career-autopilot/notification-service/domain';

const handlers = buildNotificationHandlers({ worker: DEFAULT_WORKER });

runWorker({ workerName: DEFAULT_WORKER, handlers, db, logger });
