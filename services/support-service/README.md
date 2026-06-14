# support-service

Owns FAQs (`/support/faqs`), the KB-grounded support chatbot
(`/support/chat`), and support tickets (`/support/tickets`,
`/support/tickets/my`).

**Status: EXTRACTED + CUT OVER** (set `SUPPORT_SERVICE_URL` on the BFF).
Handlers moved verbatim from `legacy/monolith/server.js` (~lines 3401–3520);
the knowledge base (`src/domain/kb.js`) is the monolith's `support-kb.js`.

Notes:
- Chat fallback still calls the Anthropic API directly — exactly the
  monolith's current behavior. The cutover to ai-orchestrator-service is a
  documented pending step (see that service's README).
- Persistence via `ticketRepository.js`, a whitelisted facade over
  `@career-autopilot/legacy-compat` (TEMPORARY adapter; same `tickets`
  collection).
- Emits `SupportTicketCreated` via the transactional outbox (non-blocking) —
  consumed by notification-worker.

Env: `SUPPORT_SERVICE_PORT` (default 4013) + existing `ANTHROPIC_API_KEY`
(optional), `MONGODB_URI`, `SESSION_SECRET`.
