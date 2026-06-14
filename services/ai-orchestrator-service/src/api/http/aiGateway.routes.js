/* Internal AI gateway routes (additive; service-to-service).

   These are NOT monolith routes — they expose the orchestrator over HTTP for
   other services to use as a single, resilient AI entry point. They are guarded
   by an optional shared secret: if INTERNAL_API_TOKEN is set, callers must send
   it as `x-internal-token`; if it is unset (dev), the guard is a no-op. They are
   also rate-limited with the shared aiLimiter. No public/user-facing surface
   changes — the SPA continues to use /ai/messages. */
import { aiLimiter } from '@career-autopilot/auth-sdk';
import { logger } from '@career-autopilot/logger';
import {
  orchestrateJSON, orchestrateComplete, orchestratorHealth,
} from '../../application/services/aiOrchestrator.js';

function internalGuard(req, res, next) {
  const required = process.env.INTERNAL_API_TOKEN || '';
  if (!required) return next(); // dev / not configured → open
  const got = req.get('x-internal-token') || '';
  if (got && got === required) return next();
  return res.status(401).json({ error: 'internal_auth_required', message: 'Missing or invalid x-internal-token.' });
}

function readPrompt(req, res) {
  const body = req.body || {};
  const user = typeof body.user === 'string' ? body.user
    : typeof body.prompt === 'string' ? body.prompt : '';
  if (!user || !user.trim()) {
    res.status(400).json({ error: 'invalid_request', message: 'A non-empty "user" (or "prompt") string is required.' });
    return null;
  }
  const system = typeof body.system === 'string' ? body.system : '';
  let maxTokens = Number(body.maxTokens || body.max_tokens || 1200);
  if (!Number.isFinite(maxTokens) || maxTokens < 1) maxTokens = 1200;
  maxTokens = Math.min(8192, Math.round(maxTokens));
  return { system, user, maxTokens };
}

export function registerAiGatewayRoutes(app) {
  app.get('/internal/ai/health', internalGuard, (req, res) => {
    res.json({ ok: true, ...orchestratorHealth() });
  });

  app.post('/internal/ai/json', internalGuard, aiLimiter, async (req, res) => {
    const input = readPrompt(req, res);
    if (!input) return;
    try {
      const result = await orchestrateJSON(input);
      res.json(result);
    } catch (err) {
      logger.error('orchestrateJSON failed', { message: err.message });
      res.status(200).json({ ok: true, degraded: true, provider: 'fallback', confidence: 'low', data: null, usage: null, attempts: [] });
    }
  });

  app.post('/internal/ai/complete', internalGuard, aiLimiter, async (req, res) => {
    const input = readPrompt(req, res);
    if (!input) return;
    try {
      const result = await orchestrateComplete(input);
      res.json(result);
    } catch (err) {
      logger.error('orchestrateComplete failed', { message: err.message });
      res.status(200).json({ ok: true, degraded: true, provider: 'fallback', confidence: 'low', text: '', usage: null, attempts: [] });
    }
  });
}
