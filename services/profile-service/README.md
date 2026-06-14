# profile-service

Owns the student career profile: pasted LinkedIn URL, job preferences,
the dashboard Career Profile card (`/profile/*`), and DB-backed cross-device
app state (`/api/user/state`, `/api/user/profile`).

**Status: EXTRACTED + CUT OVER** (set `PROFILE_SERVICE_URL` on the BFF).
Handlers moved verbatim from `legacy/monolith/server.js` (~lines 1644–1742).

Notes:
- `/profile/*` data lives in the shared session (same Mongo session store +
  `career_autopilot.sid` cookie as the monolith), so values written here are
  visible to the monolith and other services. Dev-without-Mongo caveat: with
  no MONGODB_URI each process has its own MemoryStore — documented in
  docs/migration/MIGRATION_REPORT.md.
- `/api/user/*` persists via `userStateRepository.js`, a whitelisted facade
  over `@career-autopilot/legacy-compat` (TEMPORARY adapter; same
  `user_states` collection).
- Emits `UserProfileUpdated` via the transactional outbox (non-blocking).

Env: `PROFILE_SERVICE_PORT` (default 4002) + existing `MONGODB_URI`,
`SESSION_SECRET`, optional `LINKEDIN_*`/`INDEED_*` for the capability probe.
