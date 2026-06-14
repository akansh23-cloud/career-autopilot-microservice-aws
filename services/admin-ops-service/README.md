# admin-ops-service

Owns platform ops + account lifecycle: `/api/health`, `/api/ready`,
`/api/admin/errors`, the admin user directory (`/api/admin/users*`),
`/api/account/export` (DPDP) and `DELETE /api/account` (soft delete with
7-day grace).

**Status: EXTRACTED + CUT OVER** (set `ADMIN_OPS_SERVICE_URL` on the BFF).
Sources moved verbatim: `server/routes/opsRoutes.js` (entire file) and the
admin user-directory block from `server.js` (~lines 2912–2961).

BFF routing note: only `/api/admin/users*` and `/api/admin/errors` route
here; all OTHER `/api/admin/*` routes (verification queue, ops dashboards,
etc.) remain on the monolith until their owning services are extracted —
see apps/bff/src/routes.js.

- Persistence via `adminRepository.js`, a whitelisted facade over
  `@career-autopilot/legacy-compat` (TEMPORARY adapter).
- Emits `AccountDeletionScheduled` via the outbox; cleanup-worker also runs
  the expired-deletion sweep on an interval.

Env: `ADMIN_OPS_SERVICE_PORT` (default 4014) + existing `ADMIN_EMAILS`,
`MONGODB_URI`, `SESSION_SECRET`.
