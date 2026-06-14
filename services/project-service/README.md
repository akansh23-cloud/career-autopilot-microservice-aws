# project-service

Owns the **Project OS / Project Studio** surface.

**Status: EXTRACTED + READY TO CUT OVER** (set `PROJECT_SERVICE_URL` on the BFF).
Until that env var is set the BFF default-routes these prefixes to the monolith,
so cutover and rollback are both zero-code.

## Route ownership

Inline handlers lifted verbatim into `src/api/http/projectCore.routes.js`
(from `legacy/monolith/server.js`):

- `POST /api/projects/submit`, `GET /api/projects/submissions`
- `GET /api/skills/xp`, `GET /api/skills/verified`
- `POST /api/architecture/generate`
- `POST /api/projects/generate-roadmap | generate-readme | generate-resume-bullets | generate-linkedin-post | generate-interview-prep`
- `POST /api/creator/discover | validate | blueprint | ip`, `GET /api/creator/trends`
- `POST /api/projects/analyze-github`, `POST /api/projects/verify-live-link`

Monolith route MODULES mounted byte-identical from `@career-autopilot/legacy-engines`
with injected deps (`requireAuth`, `currentUser`, `generationLimiter`, `db`):

- `/api/project-intelligence/*` (projectIntelligenceRoutes)
- `/api/project-builder/*` (projectBuilderRoutes)
- `/api/architecture/*` — spec/specs/validate/refine/export/meta (architectureRoutes)
- `/api/workspace/*` — incl. starter-pack generate/preview/**download** (workspaceRoutes)
- `/api/projects/store/*` (projectStoreRoutes)

### `/api/skills` ownership decision (evidence)

Previous notes were ambiguous and the BFF had `/api/skills` pointed at
**marketplace**. Inspecting the monolith (`server.js` ~1999–2012) the two
`/api/skills/*` handlers call `db.getSkillXpSummary` / `db.getVerifiedSkills` —
the **project** skill-XP / verification ledger fed by `/api/projects/submit`.
There is no marketplace coupling. Therefore `/api/skills` is **project-owned**
and the BFF rule was moved from `marketplace` to `project`. Marketplace does not
implement `/api/skills`.

### Conflict notes

- **Architecture generation** is deterministic: `generateArchitecture` +
  `generateArchitectureSpec` (Architecture Diagram OS) are copied byte-identical
  in `legacy-engines`; AI only enriches narrative when `enrich=true` and a key
  is present, and never changes scores/diagrams/gaps.
- **Starter-pack** generation (`/api/workspace/:projectId/starter-pack/*`)
  preserves the monolith's zip output structure and MIME behavior — the route
  module and `starterPack/*` engine are unchanged.
- **GitHub verification**: project-service keeps only the *public, OAuth-less*
  repo analysis (`/api/projects/analyze-github`) it already owned. The
  OAuth/App-token GitHub flows (`/api/integrations/github/*`) stay with
  **integrations-service**.

## Env vars

`PROJECT_SERVICE_PORT` (default 4006) plus existing platform vars:
`MONGODB_URI`, `SESSION_SECRET`, `ANTHROPIC_API_KEY` (optional; enables AI
enrichment, otherwise deterministic templates), `GITHUB_TOKEN` (optional; raises
public GitHub API rate limits), `PRODUCTHUNT_TOKEN` (optional; trends).

## Rollback

- Global: `FORCE_MONOLITH=1` on the BFF.
- Per-service: unset `PROJECT_SERVICE_URL` — these prefixes fall back to the
  monolith immediately (default route).

## Local run

```
PROJECT_SERVICE_PORT=4006 node services/project-service/src/server.js
```

## Contract tests

```
pnpm --filter @career-autopilot/project-service test
```
