/* github-sync-worker — consumes its domain events from the transactional outbox.
   STRANGLER STATUS: the synchronous request path in the owning service is
   still authoritative; this worker is the ASYNC BOUNDARY where the heavy
   lifting moves next. Today it acknowledges + structurally logs each event
   (proving the pipeline end-to-end); the TODO below is the real workload
   and is additive — nothing user-facing depends on it yet.
   Future workload: sync GitHub repos + deployment link verification on schedule */
import { runWorker } from '@career-autopilot/event-bus';
import { db } from '@career-autopilot/legacy-compat';
import { logger } from '@career-autopilot/logger';

const handlers = {
  GithubConnected: async (payload) => {
    logger.info('github-sync-worker received GithubConnected', { eventId: payload.eventId, userId: payload.userId || null });
    // TODO(extraction): sync GitHub repos + deployment link verification on schedule
  },
  GithubRepoSynced: async (payload) => {
    logger.info('github-sync-worker received GithubRepoSynced', { eventId: payload.eventId, userId: payload.userId || null });
    // TODO(extraction): sync GitHub repos + deployment link verification on schedule
  },
};

runWorker({ workerName: 'github-sync-worker', handlers, db, logger });
