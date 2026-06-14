/* document-parser-worker — consumes its domain events from the transactional outbox.
   STRANGLER STATUS: the synchronous request path in the owning service is
   still authoritative; this worker is the ASYNC BOUNDARY where the heavy
   lifting moves next. Today it acknowledges + structurally logs each event
   (proving the pipeline end-to-end); the TODO below is the real workload
   and is additive — nothing user-facing depends on it yet.
   Future workload: extract text/sections from uploaded resume files */
import { runWorker } from '@career-autopilot/event-bus';
import { db } from '@career-autopilot/legacy-compat';
import { logger } from '@career-autopilot/logger';

const handlers = {
  ResumeUploaded: async (payload) => {
    logger.info('document-parser-worker received ResumeUploaded', { eventId: payload.eventId, userId: payload.userId || null });
    // TODO(extraction): extract text/sections from uploaded resume files
  },
};

runWorker({ workerName: 'document-parser-worker', handlers, db, logger });
