# resume-service

Owns resume intelligence: `/api/resume/*` and
`/api/templates/analyze-custom-template`. Handler bodies were moved verbatim
from `legacy/monolith/server.js` (~lines 1743–1955 and 5059–5093) plus the
`resumeOsRoutes` module (`/api/resume/ats-audit`, `/api/resume/jd-match`).
Paths, request/response shapes and status codes are unchanged.

**Status: EXTRACTED + CUT OVER** (set `RESUME_SERVICE_URL` on the BFF).

## Route ownership
- `POST /api/resume/save-analysis`
- `POST /api/resume/analyze` — deterministic score + AI explanation
- `POST /api/resume/tailor` — JD fit + fact-preserving tailoring + fabrication check
- `GET|POST /api/resume/versions`, `DELETE /api/resume/versions/:id`
- `POST /api/resume/ats-audit`, `POST /api/resume/jd-match`
- `POST /api/templates/analyze-custom-template`

## Scoring behavior (preserved exactly)
The resume-quality score is computed entirely by the vendored deterministic
engine (`src/engines/resume/*`, byte-identical copies of the monolith's
`server/utils/resume/*`). The AI is used only to EXPLAIN the already-final
score (temperature 0) and is explicitly told not to change it; a per-user
content hash caches the result. **The monolith already scores out of 100**, so
no out-of-15 → out-of-100 change is introduced here. (If a separate out-of-15
display bug exists anywhere, it is a product bug to be tracked independently —
this migration changes nothing about the number.)

## Not migrated here (by design, documented)
- **PDF/DOCX text extraction** happens client-side (pdfjs-dist / mammoth in the
  SPA). The server only ever receives extracted `resumeText`; there is no
  server-side extraction route to migrate.
- **Cover letter / recruiter message / interview prep** are produced through
  the AI proxy (`/ai/messages` → ai-orchestrator-service) and the application
  package (`/api/applications/package` → tracker-service). They are not
  `/api/resume` routes and are intentionally not duplicated here.

## Env vars
`RESUME_SERVICE_PORT` (default 4003) · `ANTHROPIC_API_KEY` (optional — when
absent, analysis falls back to deterministic prose and never fails) · plus the
shared session/DB env (`SESSION_SECRET`, `MONGODB_URI`, cookie/CORS).

## Rollback
- Global: `FORCE_MONOLITH=1`.
- Per-service: unset `RESUME_SERVICE_URL` → `/api/resume/*` + `/api/templates/*`
  fall back to the monolith. No code change.

## Local run / test
Run: `pnpm --filter @career-autopilot/resume-service dev`
Test: `pnpm --filter @career-autopilot/resume-service test`
