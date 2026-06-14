# ADR-0002: legacy-compat as the temporary data-access bridge

**Status:** accepted (temporary by design)

**Context.** db.js (3,764 lines, 39 models, ~172 functions) is shared by
every domain. Splitting collections per service immediately would force a
data migration — exactly what the strangler approach avoids.

**Decision.** `packages/legacy-compat` carries byte-identical copies of
db.js / sessionStore.js / paymentsStore.js / access.js / freshness.js.
Services may use it ONLY via a per-service whitelist facade in
`src/infrastructure/repositories/`. The monolith keeps its own copies
(duplication accepted, documented); extracted domains go dormant there.

**Consequences.** Zero data migration; identical persistence semantics;
clear shrink path (Phase 6 rewrites each facade with service-owned models
against the SAME collections, then deletes the slice from legacy-compat).
Cost: two copies of dormant code until Phase 6.
