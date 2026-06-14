/* ============================================================================
   TEMPORARY COMPATIBILITY ADAPTER — packages/legacy-compat
   ----------------------------------------------------------------------------
   This package is the strangler-migration bridge. It contains the monolith's
   shared data-access layer (db.js — all Mongoose models against the EXISTING
   collections), the Mongo-backed express-session store, the subscriptions
   store, and the role/plan access matrix.

   Rules for this package:
   - Extracted services NEVER import this directly from route/handler code.
     They go through their own src/infrastructure/repositories/* facade, which
     whitelists only the functions that service owns.
   - No new code is added here. It only shrinks: as each domain's models are
     rewritten inside their owning service, the corresponding code is deleted
     here. When it is empty, the package is removed (migration Phase 6).
   - Collection names and schemas are byte-identical to the monolith, which is
     what guarantees MongoDB data compatibility during the migration.
   ============================================================================ */
export * as db from './db.js';
export * as subscriptions from './paymentsStore.js';
export * as access from './access.js';
export { createMongooseSessionStore } from './sessionStore.js';
export * as freshness from './freshness.js';
