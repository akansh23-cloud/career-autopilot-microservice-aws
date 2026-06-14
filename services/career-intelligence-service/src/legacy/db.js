/* Strangler shim: the vendored career-intelligence engine modules were copied
   BYTE-IDENTICAL from the monolith and import the monolith-root `db.js` as
   `../../../db.js`. This shim re-exports the exact symbols they use from the
   shared @career-autopilot/legacy-compat data layer (same collections/schemas),
   so the vendored code runs unchanged. This is the service's DB facade for the
   vendored engine; replace with service-owned models in Phase 6. */
export { connectDB, dbEnabled, User } from '@career-autopilot/legacy-compat/db';
