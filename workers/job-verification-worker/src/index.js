/* job-verification-worker — consumes its domain events from the transactional outbox.
   STRANGLER STATUS: the synchronous request path in the owning service is
   still authoritative; this worker is the ASYNC BOUNDARY where the heavy
   lifting moves next. Today it acknowledges + structurally logs each event
   (proving the pipeline end-to-end); the TODO below is the real workload
   and is additive — nothing user-facing depends on it yet.
   Future workload: re-verify job posting URLs (liveness, redirects, closed roles) */
import { runWorker } from '@career-autopilot/event-bus';
import { db } from '@career-autopilot/legacy-compat';
import { logger } from '@career-autopilot/logger';

const handlers = {
  JobVerified: async (payload) => {
    logger.info('job-verification-worker received JobVerified', { eventId: payload.eventId, userId: payload.userId || null });
    // TODO(extraction): re-verify job posting URLs (liveness, redirects, closed roles)
  },
  JobSaved: async (payload) => {
    logger.info('job-verification-worker received JobSaved', { eventId: payload.eventId, userId: payload.userId || null });
    // TODO(extraction): re-verify job posting URLs (liveness, redirects, closed roles)
  },
};

runWorker({ workerName: 'job-verification-worker', handlers, db, logger });
