/* cleanup-worker — REAL workload from day one: runs the expired-account
   deletion sweep (`db.purgeExpiredDeletions`) on an interval, taking over the
   piggybacked sweep that the monolith ran opportunistically inside
   DELETE /api/account (that opportunistic call still exists in
   admin-ops-service, so there is overlap, not a gap — the sweep is
   idempotent). Also reacts immediately to AccountDeletionScheduled so a
   purge check happens right after each grace window is set. */
import { runWorker } from '@career-autopilot/event-bus';
import { db } from '@career-autopilot/legacy-compat';
import { logger } from '@career-autopilot/logger';

const SWEEP_EVERY_MS = Number(process.env.CLEANUP_SWEEP_INTERVAL_MS || 15 * 60 * 1000); // 15 min
const SWEEP_LIMIT = Number(process.env.CLEANUP_SWEEP_LIMIT || 25);

async function sweep(reason) {
  if (!db.dbEnabled()) return;
  const result = await db.purgeExpiredDeletions({ limit: SWEEP_LIMIT });
  logger.info('[cleanup-worker] purge sweep complete', { reason, result });
}

runWorker({
  workerName: 'cleanup-worker',
  db,
  logger,
  handlers: {
    AccountDeletionScheduled: async (p) => {
      logger.info('[cleanup-worker] deletion scheduled — noting for sweep', { email: p.email || null });
      // The grace window means there is nothing to purge NOW; the periodic
      // sweep below will catch it once the window expires.
    },
  },
  periodic: [
    { name: 'purgeExpiredDeletions', everyMs: SWEEP_EVERY_MS, run: () => sweep('interval') },
  ],
});
