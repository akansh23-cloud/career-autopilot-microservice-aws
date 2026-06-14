/* ai-orchestrator-service — public Anthropic proxy (/ai/messages).

   Handler lifted VERBATIM from legacy/monolith/server.js (~3376-3391). Same
   path, request/response shape and status codes. The frontend Anthropic
   passthrough is unchanged. When AI_ORCHESTRATOR_URL is unset on the BFF,
   /ai/messages stays on the monolith. */
import { aiLimiter } from '@career-autopilot/auth-sdk';
import { validateBody, aiMessagesSchema } from '@career-autopilot/validation';
import { logger } from '@career-autopilot/logger';

export function registerAiProxyRoutes(app) {
app.post('/ai/messages', aiLimiter, validateBody(aiMessagesSchema), async (req, res) => {
  const key = process.env.ANTHROPIC_API_KEY;
  if (!key) return res.status(400).json({ error: { message: 'ANTHROPIC_API_KEY is not set on the server. Add it to .env or paste a key in Settings.' } });
  try {
    const r = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-api-key': key, 'anthropic-version': '2023-06-01' },
      body: JSON.stringify(req.body || {})
    });
    const data = await r.json().catch(() => ({ error: { message: 'Bad upstream response' } }));
    res.status(r.status).json(data);
  } catch (err) {
    logger.error('AI proxy failed', { message: err.message });
    res.status(502).json({ error: { message: err.message || 'AI proxy failed' } });
  }
});
}
