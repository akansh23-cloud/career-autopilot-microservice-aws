/* resume-export-worker — consumes its domain events from the transactional outbox.
   STRANGLER STATUS: the synchronous request path in the owning service is
   still authoritative; this worker is the ASYNC BOUNDARY where the heavy
   lifting moves next. Today it acknowledges + structurally logs each event
   (proving the pipeline end-to-end); the TODO below is the real workload
   and is additive — nothing user-facing depends on it yet.
   Future workload: render PDF/DOCX exports off the request path */
import { runWorker } from '@career-autopilot/event-bus';
import { db } from '@career-autopilot/legacy-compat';
import { logger } from '@career-autopilot/logger';

const handlers = {
  ResumeTailored: async (payload) => {
    logger.info('resume-export-worker received ResumeTailored', { eventId: payload.eventId, userId: payload.userId || null });
    // TODO(extraction): render PDF/DOCX exports off the request path
  },
};

runWorker({ workerName: 'resume-export-worker', handlers, db, logger });
