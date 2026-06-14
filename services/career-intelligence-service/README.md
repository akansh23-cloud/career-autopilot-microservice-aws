# career-intelligence-service

Owns the **Career / Collective Intelligence** engine: `/api/intelligence/*`.
The route module and its full deterministic engine closure were vendored
**byte-identical** from the monolith (`server/routes/careerIntelligenceRoutes.js`
plus the transitive closure across `server/services/collectiveIntelligence`,
`innovationMemory`, `synthesisIntelligence`, `projectIntelligence`,
`problemIntelligence/config`, and `server/utils/{workspace,architecture,codegen}`
— 80 files under `src/legacy/`). Paths, request/response shapes and status codes
are unchanged.

**Status: EXTRACTED + CUT OVER** (set `CAREER_INTELLIGENCE_SERVICE_URL` on the BFF).

## Route ownership
- `GET  /api/intelligence/sources` — source status (no keys leaked)
- `POST /api/intelligence/search` — natural-language collective search
- `POST /api/intelligence/create-project` — blueprint → project + workspace plan
- `POST /api/intelligence/send-to-patent` — blueprint → Patent OS idea
- `POST /api/intelligence/resume-output` — resume bullets / ATS / LinkedIn
- `POST /api/intelligence/save-memory` — store result in innovation memory

All routes require auth; all are wrapped so failures degrade (never throw to
the client). Feature-flagged by `CAREER_INTELLIGENCE_ENABLED` (default ON);
when `=0` every route returns `404 feature_disabled` exactly as today.

## Deterministic-first (preserved)
All scoring/ranking is backend-owned and deterministic inside the vendored
engine; AI only adds prose. No external API is called from the frontend.

## Scope decisions (verified from code — honest)
- **`/api/inspirations` and `/api/roadmaps` are NOT owned here.** Those are
  inline monolith routes in the inspirations/project domain (they use the
  inspirations module and create project workspaces). A previous note had them
  tentatively mapped to career-intelligence, but this service does not
  implement them, so the BFF keeps them on the monolith (`proxied`) to avoid a
  404 when this service's URL is set. They remain **pending** for the
  inspirations/project owner.
- **XP / badge routes are NOT owned here.** `/api/skills/*` (xp/verified) are
  project/marketplace-owned in the monolith and are left pending for those
  services — documented, not migrated.
- **Cross-domain bridge writes:** `create-project` writes `project_workspaces`
  and `send-to-patent` writes `patent_ideas` via the repository facade — the
  exact monolith behavior, preserved. Full ownership of those collections
  transfers to project-service / patent-service when they cut over.

## Env vars
`CAREER_INTELLIGENCE_SERVICE_PORT` (default 4009) · `CAREER_INTELLIGENCE_ENABLED`
(default on) · `ANTHROPIC_API_KEY` (optional prose only) · optional per-source
discovery flags/keys (`WIKIPEDIA_DISCOVERY_ENABLED`, `CROSSREF_MAILTO`,
`OPENALEX_MAILTO`, `DATAGOV_API_KEY`, `NASA_API_KEY`, `FDA_API_KEY`,
`ONET_USERNAME`/`ONET_PASSWORD`, … — all optional, sources self-disable when
unconfigured) · plus shared session/DB env (`SESSION_SECRET`, `MONGODB_URI`).

## Rollback
- Global: `FORCE_MONOLITH=1`.
- Per-service: unset `CAREER_INTELLIGENCE_SERVICE_URL` → `/api/intelligence/*`
  falls back to the monolith. No code change.

## Local run / test
Run: `pnpm --filter @career-autopilot/career-intelligence-service dev`
Test: `pnpm --filter @career-autopilot/career-intelligence-service test`
