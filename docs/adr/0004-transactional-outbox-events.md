# ADR-0004: Transactional outbox + in-process poller for domain events

**Status:** accepted

**Context.** The migration must introduce an event backbone without adding a
broker dependency on day one and without ever letting event plumbing break a
user-facing request.

**Decision.** Producers write events to a Mongo `platform_outbox_events`
collection via `safeEnqueue` AFTER the domain write (fire-safe, wrapped).
Workers run `runWorker`: claim → dispatch → markPublished/markFailed,
at-least-once. The bus interface is broker-agnostic; SNS/Kafka/NATS later
only changes packages/event-bus internals.

**Consequences.** Additive-only events; synchronous paths stay authoritative;
workers are killable; retries and dead-letter visibility live in the outbox
collection itself (`status`, `attempts`, `lastError`).
