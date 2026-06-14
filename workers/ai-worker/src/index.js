/* ai-worker — consumes its domain events from the transactional outbox.
   STRANGLER STATUS: the synchronous request path in the owning service is
   still authoritative; this worker is the ASYNC BOUNDARY where the heavy
   lifting moves next. Today it acknowledges + structurally logs each event
   (proving the pipeline end-to-end); the TODO below is the real workload
   and is additive — nothing user-facing depends on it yet.
   Future workload: queued AI generation jobs routed through ai-orchestrator-service */
import { runWorker } from '@career-autopilot/event-bus';
import { db } from '@career-autopilot/legacy-compat';
import { logger } from '@career-autopilot/logger';

const handlers = {
  ResumeAnalyzed: async (payload) => {
    logger.info('ai-worker received ResumeAnalyzed', { eventId: payload.eventId, userId: payload.userId || null });
    // TODO(extraction): queued AI generation jobs routed through ai-orchestrator-service
  },
  ProjectCreated: async (payload) => {
    logger.info('ai-worker received ProjectCreated', { eventId: payload.eventId, userId: payload.userId || null });
    // TODO(extraction): queued AI generation jobs routed through ai-orchestrator-service
  },
};

runWorker({ workerName: 'ai-worker', handlers, db, logger });
