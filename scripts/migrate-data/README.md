# Data migration

**There is no data migration.** That is the point of the strangler design:

- Every extracted service talks to the SAME MongoDB database, the SAME
  collections, the SAME schemas, via `@career-autopilot/legacy-compat`
  (a byte-identical copy of the monolith's `db.js`).
- Collection names are never changed (see docs/migration/MODEL_INVENTORY.md).
- The only additive collection is `platform_outbox_events` (transactional
  outbox), created automatically on first write.
- Sessions stay in the existing `sessions` collection, shared by the monolith
  and all services through the same cookie + secret.

When Phase 6 eventually rewrites models inside their owning services, those
rewrites MUST target the same collections; any future reshaping gets its own
scripted, reversible migration in this directory.
