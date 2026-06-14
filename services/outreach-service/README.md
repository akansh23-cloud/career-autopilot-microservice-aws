# outreach-service

Owns the compliant **contact + referral finder**: `/contacts/*`. Handler bodies
and the provider engine were moved verbatim from `legacy/monolith/server.js`
(~lines 2972–3369). Paths, request/response shapes and status codes are
unchanged.

**Status: EXTRACTED + CUT OVER** (set `OUTREACH_SERVICE_URL` on the BFF).

## Route ownership
- `GET /contacts/diagnostics` — provider health + accepted env aliases
- `POST /contacts/find` — find contacts at a company (contactsLimiter)
- `POST /contacts/referrals` — referral paths / likely teammates (contactsLimiter)
- `GET /contacts/providers` — provider configuration status

### `/opportunities` is NOT owned here (decision)
Earlier notes suggested `/opportunities` might be an outreach route. The code
shows otherwise: `/opportunities/*` discovers hackathons/contests (Codeforces,
Devpost, SerpAPI) and produces prep/resume artifacts — job-board / discovery,
with no contact or referral logic. It stays with **jobs-service** (matching the
current BFF mapping). Outreach is strictly the `/contacts/*` provider lookups.

## Auth
`/contacts` is a `PROTECTED_PREFIX` in the monolith; the same `requireAuth`
gate is applied here. Stateless — no DB models of its own.

## Env vars (all optional; degrade gracefully)
`OUTREACH_SERVICE_PORT` (default 4010) · `HUNTER_API_KEY` (or `HUNTERIO_API_KEY`
/ `HUNTER_KEY`) · `PDL_API_KEY` (or `PEOPLE_DATA_LABS_API_KEY` /
`PEOPLEDATALABS_API_KEY`) · `APOLLO_API_KEY` · `SNOV_API_KEY` (or
`SNOV_CLIENT_ID` + `SNOV_CLIENT_SECRET`) · `ROCKETREACH_API_KEY` · `SERPAPI_KEY`
· plus the shared session/DB env used by the pipeline. No provider key is ever
required: missing keys are reported inactive and compliant fallbacks are
returned. All provider calls are server-side only.

## Rollback
- Global: `FORCE_MONOLITH=1`.
- Per-service: unset `OUTREACH_SERVICE_URL` → `/contacts/*` falls back to the
  monolith. No code change.

## Local run / test
Run: `pnpm --filter @career-autopilot/outreach-service dev`
Test: `pnpm --filter @career-autopilot/outreach-service test`
