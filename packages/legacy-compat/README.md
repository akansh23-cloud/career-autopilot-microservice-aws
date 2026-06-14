# @career-autopilot/legacy-compat — TEMPORARY

Strangler-migration bridge containing the monolith's `db.js` (all Mongoose
models, unchanged collection names), session store, subscriptions store and
access matrix. See header of `src/index.js` for the rules. **Every import of
this package is a tracked migration debt** — listed in
`docs/migration/MIGRATION_REPORT.md` under "Temporary compatibility adapters".
