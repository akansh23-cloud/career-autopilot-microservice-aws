/* ============================================================================
   /support/* — handler bodies moved VERBATIM from legacy/monolith/server.js
   (~lines 3401–3520). Paths, response shapes and status codes are unchanged.

   AI note: the grounded fallback still calls the Anthropic API directly,
   exactly as the monolith does today (status-quo preserved). Routing this
   call through ai-orchestrator-service is the documented pending cutover —
   see services/ai-orchestrator-service/README.md.
   ============================================================================ */
import { requireAuth, currentUser, supportChatLimiter, ticketLimiter } from '@career-autopilot/auth-sdk';
import { validateBody, supportChatSchema, ticketSchema } from '@career-autopilot/validation';
import { makeEvent } from '@career-autopilot/contracts';
import { safeEnqueue } from '@career-autopilot/event-bus';
import { FAQS, QUICK_ACTIONS, matchFaq } from '../../domain/kb.js';
import * as repo from '../../infrastructure/repositories/ticketRepository.js';

export function registerSupportRoutes(app, { outbox = null } = {}) {
  app.get('/support/faqs', (req, res) => {
    res.json({
      quickActions: QUICK_ACTIONS,
      faqs: FAQS.map(({ id, category, q, a }) => ({ id, category, q, a })),
      categories: [...new Set(FAQS.map((f) => f.category))],
    });
  });

  app.post('/support/chat', supportChatLimiter, validateBody(supportChatSchema), async (req, res) => {
    try {
      const message = String((req.body && req.body.message) || '').trim().slice(0, 1000);
      if (!message) return res.status(400).json({ error: 'empty_message' });

      const { best, confident, related } = matchFaq(message);

      // Strong, confident FAQ hit → answer directly from the knowledge base.
      if (best && confident) {
        return res.json({
          source: 'faq',
          reply: best.a,
          faq: { id: best.id, q: best.q, category: best.category },
          related: related.map((r) => ({ id: r.id, q: r.q })),
          suggestTicket: false,
        });
      }

      // No confident match → try the AI model, GROUNDED strictly on the KB.
      const key = process.env.ANTHROPIC_API_KEY;
      if (key) {
        const kb = FAQS.map((f) => `Q: ${f.q}\nA: ${f.a}`).join('\n\n');
        const system =
          'You are the in-app support assistant for "Career Autopilot", a job-search & resume SaaS. ' +
          'Answer ONLY using the KNOWLEDGE BASE below. Be concise, friendly and give concrete steps. ' +
          'Never invent features, never reveal API keys, environment variables, stack traces or internal config. ' +
          'If the question is not covered by the knowledge base, reply with exactly the token NO_ANSWER and nothing else.\n\n' +
          `KNOWLEDGE BASE:\n${kb}`;
        try {
          const r = await fetch('https://api.anthropic.com/v1/messages', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'x-api-key': key, 'anthropic-version': '2023-06-01' },
            body: JSON.stringify({
              model: 'claude-sonnet-4-20250514',
              max_tokens: 400,
              system,
              messages: [{ role: 'user', content: message }],
            }),
          });
          const data = await r.json().catch(() => ({}));
          const text = (data.content || []).filter((b) => b.type === 'text').map((b) => b.text).join('\n').trim();
          if (text && !/NO_ANSWER/i.test(text)) {
            return res.json({
              source: 'ai',
              reply: text,
              related: (related.length ? related : best ? [best] : []).map((r) => ({ id: r.id, q: r.q })),
              suggestTicket: false,
            });
          }
        } catch { /* fall through to ticket suggestion */ }
      }

      // Soft FAQ hint if we had a weak match; otherwise suggest a ticket.
      return res.json({
        source: best ? 'faq-weak' : 'fallback',
        reply: best
          ? `I think this might help:\n\n${best.a}\n\nIf that doesn't solve it, you can create a support ticket and our team will follow up.`
          : "I couldn't find that in our help center. Create a support ticket and our team will get back to you with the details.",
        faq: best ? { id: best.id, q: best.q, category: best.category } : null,
        related: related.map((r) => ({ id: r.id, q: r.q })),
        suggestTicket: true,
      });
    } catch (err) {
      res.status(500).json({ error: 'support_chat_failed' });
    }
  });

  app.post('/support/tickets', ticketLimiter, validateBody(ticketSchema), async (req, res) => {
    try {
      const b = req.body || {};
      const me = currentUser(req);
      const name = String(b.name || me?.name || '').trim().slice(0, 120);
      const email = String(b.email || me?.email || '').trim().slice(0, 160);
      const subject = String(b.subject || '').trim().slice(0, 200);
      const message = String(b.message || '').trim().slice(0, 5000);
      const category = String(b.category || 'general').trim().slice(0, 40);
      const priority = ['low', 'normal', 'high', 'urgent'].includes(b.priority) ? b.priority : 'normal';

      if (!email || !subject || !message) {
        return res.status(400).json({ ok: false, error: 'missing_fields', message: 'Email, subject and message are required.' });
      }

      const userId = me && repo.dbEnabled() ? (await repo.getUser({ id: me.id, email: me.email }))?.id || null : null;
      const result = await repo.createTicket({ userId, name, email, category, subject, message, priority });

      // If the DB is off we still acknowledge so the UX never dead-ends.
      if (!result.stored) {
        return res.json({
          ok: true, stored: false,
          message: 'Ticket received. (Database not configured — connect MONGODB_URI to persist tickets.)',
          ticket: { subject, category, priority, status: 'open' },
        });
      }
      try {
        safeEnqueue(outbox, makeEvent('SupportTicketCreated', {
          userId: userId ? String(userId) : undefined,
          email: email || undefined,
          ticketId: result.ticket?.id ? String(result.ticket.id) : undefined,
          subject, category, priority,
        }));
      } catch { /* event plumbing must never break the request */ }
      res.json({ ok: true, stored: true, message: 'Support ticket created.', ticket: result.ticket });
    } catch (err) {
      res.status(500).json({ ok: false, error: 'ticket_create_failed' });
    }
  });

  app.get('/support/tickets/my', requireAuth, async (req, res) => {
    try {
      const me = req.user;
      const dbUser = repo.dbEnabled() ? await repo.getUser({ id: me.id, email: me.email }) : null;
      const tickets = await repo.ticketsByUser({ userId: dbUser?.id, email: me.email });
      res.json({ ok: true, dbEnabled: repo.dbEnabled(), tickets });
    } catch (err) {
      res.status(500).json({ ok: false, error: 'tickets_fetch_failed', tickets: [] });
    }
  });
}
