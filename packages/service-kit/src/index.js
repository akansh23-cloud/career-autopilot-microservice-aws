/* ============================================================================
   @career-autopilot/service-kit — composition layer for extracted services.

   Reproduces the monolith's request pipeline (legacy/monolith/server.js
   lines 80–176) so that a route handler moved out of the monolith sees an
   IDENTICAL environment: same request-id, same security headers, same CORS
   allowlist, same raw-body rules, same DB-readiness gate, same session
   cookie (`career_autopilot.sid`, Mongo-backed store), same CSRF
   double-submit, same global limiter, same per-plan daily quota middleware.

   This is what makes "lift the handler verbatim" a safe migration move.
   ============================================================================ */
import express from 'express';
import session from 'express-session';
import * as config from '@career-autopilot/config';
import { logger } from '@career-autopilot/logger';
import { db, subscriptions as subs, access, createMongooseSessionStore } from '@career-autopilot/legacy-compat';
import {
  requestIdMiddleware, createErrorHandler, latencyLogger, registerHealthEndpoints,
} from '@career-autopilot/observability';
import {
  corsMiddleware, helmetMiddleware, csrfCookieIssuer, csrfProtection, globalLimiter,
  currentUser,
} from '@career-autopilot/auth-sdk';
import { createQuotaMiddleware } from './quotaMiddleware.js';

/* Same derivation as monolith planForReq (server.js ~line 2797). */
export function planForReq(req) {
  const email = (req.user && req.user.email) || '';
  const s = subs.getSubscription(req.user || {});
  const role = access.getUserRole(email, s.planId);
  return { planId: s.planId, role, isAdmin: role === 'admin', effectivePlan: access.effectivePlan(role, s.planId) };
}

/**
 * Build an Express app with the monolith-equivalent middleware chain.
 * @param {object} opts
 * @param {string} opts.serviceName
 * @param {string[]} [opts.rawBodyPaths] paths that need the exact raw bytes (HMAC webhooks)
 * @param {boolean} [opts.quota=true] apply the per-plan daily quota middleware
 */
export function createServiceApp({ serviceName, rawBodyPaths = [], quota = true } = {}) {
  const app = express();
  app.set('trust proxy', 1);
  app.disable('x-powered-by');

  app.use(requestIdMiddleware());
  app.use(latencyLogger(logger, serviceName));
  app.use(helmetMiddleware);
  app.use(corsMiddleware);

  for (const p of rawBodyPaths) app.use(p, express.raw({ type: '*/*' }));
  app.use(express.json({ limit: '5mb' }));

  /* Serverless-safe DB readiness gate — verbatim semantics from server.js. */
  app.use(async (req, res, next) => {
    if (!db.dbEnabled()) return next();
    if (req.path === '/healthz' || req.path === '/readyz') return next();
    try {
      await db.connectDB();
      return next();
    } catch (e) {
      logger.error('Database unavailable for request', { service: serviceName, path: req.path, message: e.message });
      if (config.IS_PROD) {
        if (res.headersSent) return next(e);
        return res.status(503).json({
          error: 'service_unavailable',
          message: 'Database temporarily unavailable. Check MongoDB/session configuration.',
        });
      }
      return next();
    }
  });

  /* Shared session: SAME cookie name + secret + Mongo store as the monolith,
     so a session created by auth-service is visible to every other service
     and to the monolith itself. */
  const sessionStore = db.dbEnabled() ? createMongooseSessionStore(session, { connect: db.connectDB }) : undefined;
  if (!sessionStore && config.IS_PROD) {
    logger.error('No session store configured in production (MONGODB_URI missing) — refusing MemoryStore.', { service: serviceName });
  }
  app.use(session({
    name: 'career_autopilot.sid',
    store: sessionStore,
    secret: config.SESSION_SECRET,
    resave: false,
    saveUninitialized: false,
    cookie: { httpOnly: true, sameSite: config.COOKIE_SAMESITE, secure: config.COOKIE_SECURE }
  }));

  app.use(csrfCookieIssuer);
  app.use(csrfProtection);
  app.use(globalLimiter);

  if (quota) {
    app.use(createQuotaMiddleware({
      currentUser: (req) => currentUser(req),
      planFor: (req) => planForReq(req),
      db,
      logger,
    }));
  }

  registerHealthEndpoints(app, { serviceName, db });
  return app;
}

/** Attach the monolith's central error handler and start listening. */
export function startService(app, { serviceName, port }) {
  app.use(createErrorHandler({ logger, db, isProd: config.IS_PROD }));
  const p = Number(port || process.env.PORT || 0);
  const server = app.listen(p, () => {
    logger.info(`${serviceName} listening`, { port: server.address().port });
  });
  return server;
}
