/* prior-art-worker — consumes its domain events from the transactional outbox.
   STRANGLER STATUS: the synchronous request path in the owning service is
   still authoritative; this worker is the ASYNC BOUNDARY where the heavy
   lifting moves next. Today it acknowledges + structurally logs each event
   (proving the pipeline end-to-end); the TODO below is the real workload
   and is additive — nothing user-facing depends on it yet.
   Future workload: long-running prior-art searches for patent ideas */
import { runWorker } from '@career-autopilot/event-bus';
import { db } from '@career-autopilot/legacy-compat';
import { logger } from '@career-autopilot/logger';

const handlers = {
  PatentIdeaGenerated: async (payload) => {
    logger.info('prior-art-worker received PatentIdeaGenerated', { eventId: payload.eventId, userId: payload.userId || null });
    // TODO(extraction): long-running prior-art searches for patent ideas
  },
  PriorArtSearchCompleted: async (payload) => {
    logger.info('prior-art-worker received PriorArtSearchCompleted', { eventId: payload.eventId, userId: payload.userId || null });
    // TODO(extraction): long-running prior-art searches for patent ideas
  },
};

runWorker({ workerName: 'prior-art-worker', handlers, db, logger });
