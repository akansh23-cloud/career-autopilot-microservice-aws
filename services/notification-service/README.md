# notification-service

Owns **notification delivery + delivery idempotency**. This is the single source
of truth that the **notification-worker** consumes.

**Status: IMPLEMENTED (not a shell).**

## Why there are no product HTTP routes

The monolith never exposed notification HTTP endpoints — notifications have
always been an asynchronous consumer of the transactional outbox
(`platform_outbox_events`). Fabricating product routes here would be dishonest.
Instead this service:

1. **Owns the delivery logic** (`src/domain/deliveryService.js`) — structured
   log + optional `NOTIFY_WEBHOOK_URL` webhook. Verbatim behavior from the
   original worker.
2. **Owns a real idempotency guard** (`src/domain/idempotency.js`).
3. **Exposes an operator health surface** (`/internal/notifications/*`).

The **notification-worker** now imports `buildNotificationHandlers()` from
`@career-autopilot/notification-service/domain` instead of defining its own
`deliver()` + handlers, so the two can never drift.

## Idempotency (the core deliverable)

- **Collection:** `notification_deliveries`
- **Unique index:** `{ worker: 1, eventId: 1 }` — the dedupe key.
- **Status:** `processing | delivered | dead_letter`.
- **First delivery:** claim (insert) → run delivery → mark `delivered`.
- **Redelivery after success:** duplicate-key hit → status `delivered` → **skip**
  (no double notification). This closes the gap that `runWorker` has no dedupe
  and `OutboxPoller.markFailed` re-queues events.
- **Retry / dead-letter:** failures increment `attempts`; once they exceed
  `NOTIFICATION_MAX_ATTEMPTS` (default 8) the row is parked as `dead_letter`,
  delivery stops, and the outbox doc is allowed to complete (no infinite retry).
  Under the cap, the guard rethrows so the `OutboxPoller` retries the outbox row.
- **No DB (dev):** the guard delivers best-effort (at-least-once) and labels the
  result `noStore` — exactly the monolith's degraded behavior.

Exactly-once is impossible without distributed transactions; this provides
strong de-duplication for the success path plus a bounded, observable
dead-letter path.

## Health surface

- `GET /internal/notifications/health` — counts by status for the outbox and the
  delivery ledger, handled events, collection names, webhook-configured flag.
- `GET /internal/notifications/dead-letter?limit=` — parked failures for triage.

Both are guarded by `INTERNAL_API_TOKEN` (`x-internal-token`) when set; open in dev.

## Env vars

`NOTIFICATION_SERVICE_PORT` (default 4015), `MONGODB_URI`, `NOTIFY_WEBHOOK_URL`
(optional Slack/webhook sink), `NOTIFICATION_MAX_ATTEMPTS` (default 8),
`INTERNAL_API_TOKEN` (optional).

## Rollback

Events are additive — no user flow depends on delivery. Stop the worker and/or
unset `NOTIFICATION_SERVICE_URL` on the BFF (there are no product routes to fall
back, so this is a no-op for users). `FORCE_MONOLITH=1` still applies globally.

## Local run

```
# service (health surface)
NOTIFICATION_SERVICE_PORT=4015 node services/notification-service/src/server.js
# worker (delivery), shares this service's domain code
node workers/notification-worker/src/index.js
```

## Contract tests

```
pnpm --filter @career-autopilot/notification-service test
```
