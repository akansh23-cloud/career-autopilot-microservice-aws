# auth-service

Owns user identity: Google OAuth sign-in, dev login, `/auth/me`, logout,
connector OAuth (LinkedIn/Indeed) start/callback/status/config/logout, and
the `/apply/:provider/submit` stub.

**Status: EXTRACTED + CUT OVER** (set `AUTH_SERVICE_URL` on the BFF).
Handler bodies were moved verbatim from `legacy/monolith/server.js`
(~lines 1137–1716); paths, response shapes and status codes are unchanged.

- Session: same `career_autopilot.sid` cookie + Mongo store as the monolith.
- Stateless identity fallback: HMAC-signed `ca_user` cookie (SESSION_SECRET).
- Persistence: `src/infrastructure/repositories/userRepository.js` — a
  whitelisted facade over `@career-autopilot/legacy-compat` (TEMPORARY
  adapter; same `users` collection).
- Emits `UserRegistered` via the transactional outbox (non-blocking).

Env: `AUTH_SERVICE_PORT` (default 4001) plus the monolith's existing
`GOOGLE_CLIENT_ID/SECRET/REDIRECT_URI`, `LINKEDIN_*`, `INDEED_*`,
`SESSION_SECRET`, `MONGODB_URI`, `ALLOW_DEV_LOGIN`, `FRONTEND_ORIGIN`.

Run: `pnpm --filter @career-autopilot/auth-service dev` · Test: `pnpm --filter @career-autopilot/auth-service test`
