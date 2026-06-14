# ai-orchestrator-service

Owns AI generation: the **public Anthropic proxy** (`/ai/messages`) and an
**additive internal AI gateway** (`/internal/ai/*`).

**Status: IMPLEMENTED (not a shell).** Set `AI_ORCHESTRATOR_URL` on the BFF to
route `/ai` here; until then `/ai/messages` stays on the monolith and the
internal gateway is simply unreachable (zero user-facing change).

## What it does

### Public proxy — `/ai/messages` (verbatim)

Lifted byte-for-byte from `legacy/monolith/server.js` (~3376–3391): `aiLimiter`
+ `validateBody(aiMessagesSchema)`, forwards to the Anthropic Messages API with
the server key, and mirrors upstream status/body. Same 400 when
`ANTHROPIC_API_KEY` is unset; same 502 on proxy failure.

### Internal gateway — `/internal/ai/{json,complete,health}` (new)

Wraps the **same** provider stack the monolith already uses for Problem
Intelligence (`getAIProvider` + the anthropic/openai/gemini/fallback clients in
`@career-autopilot/legacy-engines`) and adds production concerns:

- **Primary provider** from `AI_PROVIDER` (`resolveActiveProvider`).
- **Fallback chain**: primary → other configured providers → deterministic
  degradation (`data:null`, `degraded:true`). Callers must keep their existing
  deterministic fallbacks; this never invents scores.
- **Timeout** per attempt (`Promise.race`), default 20s
  (`AI_ORCHESTRATOR_TIMEOUT_MS` / `AI_TIMEOUT_MS`).
- **Bounded retry** for transient (timeout/network) failures only
  (`AI_ORCHESTRATOR_MAX_RETRIES`, default 1); JSON generation is idempotent so
  retrying is safe. Non-transient errors are not retried.
- **Structured, never-throwing** results with `attempts[]` degradation metadata.
- **Optional guard**: if `INTERNAL_API_TOKEN` is set, callers must send
  `x-internal-token`; unset → open (dev). Rate-limited with the shared `aiLimiter`.

`GET /internal/ai/health` returns the active provider, configured providers, the
resolved chain, timeouts, and model resolution — **no secrets**.

## Env vars (honest notes)

`AI_ORCHESTRATOR_SERVICE_PORT` (default 4016).

Provider selection/keys (unchanged from the monolith's `piConfig`):
`AI_PROVIDER`, `ANTHROPIC_API_KEY`, `OPENAI_API_KEY`, `OPENAI_BASE_URL`,
`GEMINI_API_KEY`, and the shared `AI_MODEL`.

**Model env preservation:** the monolith only ever read a single shared
`AI_MODEL` (anthropic client default `claude-sonnet-4-20250514`, gemini default
`gemini-1.5-flash`). The task asked to preserve `ANTHROPIC_MODEL` / `GEMINI_MODEL`;
those were not previously read anywhere, so they are added here as **optional
per-provider overrides** layered on top of `AI_MODEL` (with `OPENAI_MODEL` for
symmetry). If they are unset, behavior is identical to before.

New optional tuning: `AI_ORCHESTRATOR_TIMEOUT_MS` (or `AI_TIMEOUT_MS`),
`AI_ORCHESTRATOR_MAX_RETRIES`, `INTERNAL_API_TOKEN`.

## Known limitations

- **Token/cost metadata** is reported as `usage:null`: the current legacy
  provider clients (`complete`) return text only and do not surface upstream
  token usage. The field is in place for when clients are upgraded to pass it
  through; this avoids fabricating numbers.
- The internal gateway is additive; no monolith caller uses it yet. It is wired
  so future service-to-service AI calls have one resilient entry point.

## Rollback

- Global: `FORCE_MONOLITH=1`.
- Per-service: unset `AI_ORCHESTRATOR_URL` → `/ai` falls back to the monolith.

## Local run

```
AI_ORCHESTRATOR_SERVICE_PORT=4016 node services/ai-orchestrator-service/src/server.js
```

## Contract tests

```
pnpm --filter @career-autopilot/ai-orchestrator-service test
```
