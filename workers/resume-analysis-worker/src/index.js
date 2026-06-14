/* resume-analysis-worker — consumes its domain events from the transactional outbox.
   STRANGLER STATUS: the synchronous request path in the owning service is
   still authoritative; this worker is the ASYNC BOUNDARY where the heavy
   lifting moves next. Today it acknowledges + structurally logs each event
   (proving the pipeline end-to-end); the TODO below is the real workload
   and is additive — nothing user-facing depends on it yet.
   Future workload: pre-compute deterministic resume scores + cache warmup for re-uploads */
import { runWorker } from '@career-autopilot/event-bus';
import { db } from '@career-autopilot/legacy-compat';
import { logger } from '@career-autopilot/logger';

const handlers = {
  ResumeUploaded: async (payload) => {
    logger.info('resume-analysis-worker received ResumeUploaded', { eventId: payload.eventId, userId: payload.userId || null });
    // TODO(extraction): pre-compute deterministic resume scores + cache warmup for re-uploads
  },
  ResumeAnalyzed: async (payload) => {
    logger.info('resume-analysis-worker received ResumeAnalyzed', { eventId: payload.eventId, userId: payload.userId || null });
    // TODO(extraction): pre-compute deterministic resume scores + cache warmup for re-uploads
  },
};

runWorker({ workerName: 'resume-analysis-worker', handlers, db, logger });
