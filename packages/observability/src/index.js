/* Re-exports the monolith's proven request-id middleware and error handler
   (moved verbatim from legacy server/utils/observability.js), plus
   latency logging and standard /health + /ready helpers for services. */
export { requestIdMiddleware, createErrorHandler } from './legacy-observability.js';

export function latencyLogger(logger, serviceName) {
  return (req, res, next) => {
    const start = process.hrtime.bigint();
    res.on('finish', () => {
      const ms = Number(process.hrtime.bigint() - start) / 1e6;
      logger.info('request', {
        service: serviceName,
        requestId: req.requestId || null,
        method: req.method,
        path: req.originalUrl || req.url,
        status: res.statusCode,
        durationMs: Math.round(ms * 10) / 10,
      });
    });
    next();
  };
}

/* Standard liveness/readiness used by every extracted service.
   /healthz never touches dependencies; /readyz pings them. */
export function registerHealthEndpoints(app, { serviceName, db = null, extraChecks = [] } = {}) {
  app.get('/healthz', (req, res) => {
    res.json({ ok: true, service: serviceName, time: new Date().toISOString() });
  });
  app.get('/readyz', async (req, res) => {
    const checks = { service: serviceName };
    let ok = true;
    if (db && db.dbEnabled && db.dbEnabled()) {
      try { await db.connectDB(); checks.db = 'connected'; }
      catch (e) { ok = false; checks.db = 'unreachable'; checks.dbError = e.message; }
    } else {
      checks.db = 'off';
    }
    for (const check of extraChecks) {
      try { Object.assign(checks, await check()); } catch (e) { ok = false; checks.checkError = e.message; }
    }
    res.status(ok ? 200 : 503).json({ ok, ...checks, time: new Date().toISOString() });
  });
}
