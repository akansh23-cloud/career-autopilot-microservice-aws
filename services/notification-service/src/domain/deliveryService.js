/* ============================================================================
   notification-service — delivery logic (single source of truth).

   This is the ONE place notification delivery lives. The notification-worker
   imports `buildNotificationHandlers()` from this package instead of defining
   its own copy, so delivery + idempotency can never drift between the two.

   Delivery today: structured log + optional generic webhook (NOTIFY_WEBHOOK_URL,
   e.g. a Slack incoming webhook). Adding email/SMS later only touches `deliver()`.
   The synchronous request paths never wait on this code (events are additive).
   ============================================================================ */
import { logger } from '@career-autopilot/logger';

export async function deliver(title, lines) {
  const text = `${title}\n${lines.filter(Boolean).join('\n')}`;
  logger.info('[notification] ' + title, { lines });
  const url = process.env.NOTIFY_WEBHOOK_URL || '';
  if (!url) return;
  try {
    await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text }),
    });
  } catch (e) {
    logger.warn('[notification] webhook delivery failed (non-fatal)', { message: e.message });
  }
}

/* One deliverer per notification-worthy event. Pure delivery — no idempotency
   here; the guard wraps these (see notificationHandlers.js). Verbatim behavior
   from the original notification-worker. */
export const deliverers = {
  SupportTicketCreated: (p) => deliver(
    `🎫 New support ticket: ${p.subject || '(no subject)'}`,
    [
      p.email ? `From: ${p.email}` : null,
      p.category ? `Category: ${p.category}` : null,
      p.priority ? `Priority: ${p.priority}` : null,
      p.ticketId ? `Ticket: ${p.ticketId}` : null,
    ],
  ),
  PaymentSucceeded: (p) => deliver(
    `💸 Payment succeeded: ${p.planId}`,
    [
      p.email ? `User: ${p.email}` : null,
      p.amount != null ? `Amount: ₹${(p.amount / 100).toFixed(2)}` : null,
      p.paymentId ? `Payment: ${p.paymentId}` : null,
    ],
  ),
  UserRegistered: (p) => deliver(
    `👋 New user registered`,
    [p.email ? `Email: ${p.email}` : null, p.provider ? `Provider: ${p.provider}` : null],
  ),
  AccountDeletionScheduled: (p) => deliver(
    `🗑️ Account deletion scheduled (7-day grace)`,
    [p.email ? `User: ${p.email}` : null],
  ),
};

export const HANDLED_EVENTS = Object.freeze(Object.keys(deliverers));
