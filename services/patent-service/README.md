# patent-service

Owns the **Patent OS** surface.

**Status: EXTRACTED + READY TO CUT OVER** (set `PATENT_SERVICE_URL` on the BFF).
Until set, the BFF default-routes these prefixes to the monolith.

## Route ownership

Inline handlers lifted verbatim into `src/api/http/patentCore.routes.js`
(from `legacy/monolith/server.js` ~2329–2677):

- `/api/patent/assess | records (+ /:id) | dashboard`
- `/api/patents/dashboard`
- `/api/patents/ideas` (+ `/:id` GET/PATCH/DELETE)
- `/api/patents/ideas/:id/strengthen | score | prior-art-plan | prior-art | disclosure | convert-to-project | feedback`
- `/api/patents/prior-art/:recordId` (DELETE)
- `/api/patents/pipeline | activity | disclosures`

Monolith route module mounted byte-identical from `@career-autopilot/legacy-engines`:

- `/api/problem-intelligence/*` (problemIntelligenceRoutes — Innovation & Patent
  Intelligence OS) with injected deps `{ requireAuth, currentUser, generationLimiter, persistenceStatus, db }`.

## Behavior preservation (incl. known limitations)

- **Scores are deterministic.** `assessPatentReadiness`, `scorePatentIdea`,
  `generateIdeasDeterministic`, `strengthenIdea`, `priorArtPlan`,
  `generateDisclosure` and the patent-memory engine are copied byte-identical in
  `legacy-engines`. AI (when `ANTHROPIC_API_KEY` is set and `useAI !== false`)
  only fills prose / idea drafts; it never sets or changes a score, and the
  service falls back to the deterministic engine when AI is absent or fails.
- No "better patent intelligence" was invented. The conservative language and
  disclaimers (`PATENT_DISCLAIMER`, `PATENT_OS_DISCLAIMER`) are unchanged.
- `searchLivePriorArt` retains its current best-effort, degrade-safe behavior.
- Persistence status codes use the shared `persistenceStatus()` helper exactly
  as the monolith (200 in dev/no-DB, 503 in prod without DB, 500 on DB error).

## Env vars

`PATENT_SERVICE_PORT` (default 4008) plus existing platform vars:
`MONGODB_URI`, `SESSION_SECRET`, `ANTHROPIC_API_KEY` (optional), plus the
Innovation OS discovery vars consumed by `problemIntelligence` (e.g.
`PROBLEM_INTELLIGENCE_ENABLED`, `GITHUB_TOKEN`, `AI_PROVIDER`, `AI_MODEL`) — all
optional and degrade safely.

## Rollback

- Global: `FORCE_MONOLITH=1`.
- Per-service: unset `PATENT_SERVICE_URL` → prefixes fall back to the monolith.

## Local run

```
PATENT_SERVICE_PORT=4008 node services/patent-service/src/server.js
```

## Contract tests

```
pnpm --filter @career-autopilot/patent-service test
```
