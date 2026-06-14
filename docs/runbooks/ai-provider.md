# Runbook: AI features degraded

Design: EVERY AI call is optional — deterministic fallbacks keep features
working. Degradation looks like "less rich text", never an error page.

1. Support chat answering only from FAQs / suggesting tickets:
   `ANTHROPIC_API_KEY` missing/invalid on support-service, or provider 4xx —
   check service logs; the route never 500s for provider failures.
2. Resume analysis returns score but no AI summary: same key check on the
   monolith (resume routes not yet extracted). The SCORE is deterministic and
   unaffected by provider health — never debug score changes as an AI issue.
3. Rate limited by provider: requests fall back silently; consider raising
   `RATE_AI_PER_HOUR` only after provider headroom is confirmed.
4. Future: once ai-orchestrator-service is live, keys exist ONLY there; this
   runbook then starts at its /healthz.
