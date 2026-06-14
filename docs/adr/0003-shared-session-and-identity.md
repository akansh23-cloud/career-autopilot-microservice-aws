# ADR-0003: Shared session store + signed identity cookie (no auth hop)

**Status:** accepted

**Context.** The monolith authenticates via an express-session (Mongo store)
plus a serverless-safe HMAC-signed `ca_user` cookie fallback. Frontend,
OAuth redirect URIs and CSRF all assume same-origin cookies.

**Decision.** Every service mounts the SAME session middleware (cookie
`career_autopilot.sid`, same `SESSION_SECRET`, same Mongo `sessions`
collection) and the same `requireAuth` that accepts session OR `ca_user`.
No synchronous call to auth-service is ever needed to authenticate a request.

**Consequences.** Identical auth behavior everywhere; no latency or
availability coupling on the request path; instant per-service rollback stays
safe. Limitation: with no MONGodb (bare local dev) sessions are per-process —
documented in MIGRATION_REPORT; docker-compose dev includes Mongo.
