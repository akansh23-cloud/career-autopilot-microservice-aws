/* ============================================================================
   legacy-engines db shim.

   The monolith engines copied under src/server/* import the shared data layer
   with a relative `../../../db.js` (e.g. innovationMemory/memoryStore.js,
   problemIntelligence/store.js, collectiveIntelligence/intelligenceStore.js).

   In the monolith that path resolves to legacy/monolith/db.js. Inside this
   package the same relative path lands here. To keep ONE Mongo connection
   pool and ONE set of Mongoose models across the whole platform, this shim
   simply re-exports the canonical data layer from @career-autopilot/legacy-compat
   (which is itself the monolith's db.js, byte-identical). No second pool, no
   model re-registration drift.

   This indirection is the only file in the package that is NOT a verbatim copy
   of the monolith — and it adds no behaviour, it only re-points an import.
   ============================================================================ */
export { connectDB, dbEnabled, User } from '@career-autopilot/legacy-compat/db';
