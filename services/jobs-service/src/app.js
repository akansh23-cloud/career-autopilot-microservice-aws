/* jobs-service application composition: owns /jobs/* (search, sources, verify,
   diagnostics) and /opportunities/* (hackathons/contests discovery + prep/
   resume artifacts). Stateless — wraps public/structured job & opportunity
   APIs with graceful degradation; no DB models of its own. The monolith-
   equivalent request pipeline (session, CSRF, limiters, DB-readiness gate)
   comes from service-kit so auth/session behavior is identical. */
import { createServiceApp } from '@career-autopilot/service-kit';
import { registerJobsRoutes } from './api/http/jobs.routes.js';
import { registerOpportunitiesRoutes } from './api/http/opportunities.routes.js';

export function buildApp() {
  const app = createServiceApp({ serviceName: 'jobs-service' });
  registerJobsRoutes(app);
  registerOpportunitiesRoutes(app);
  /* JSON 404 for unmatched owned routes — same shape as the monolith's
     app.use([...prefixes], …) so API clients never get HTML for a mistyped
     path. Registered AFTER routes; only fires for unmatched paths. */
  app.use(['/jobs', '/api/jobs', '/opportunities'], (req, res) => {
    res.status(404).json({ error: 'not_found', message: `No such endpoint: ${req.method} ${req.path}` });
  });
  return app;
}
