/* tracker-service application composition: owns /dashboard/summary (per-user
   application funnel + analytics) and /api/applications/package (deterministic
   application package generator). Reads the same MongoDB collections as the
   monolith (user-scoped) via the repository facade; AI only refines tone.
   Pipeline from service-kit is identical to the monolith. */
import { createServiceApp } from '@career-autopilot/service-kit';
import { registerTrackerRoutes } from './api/http/tracker.routes.js';

export function buildApp() {
  const app = createServiceApp({ serviceName: 'tracker-service' });
  registerTrackerRoutes(app);
  /* JSON 404 for unmatched owned routes — same shape as the monolith. */
  app.use(['/dashboard', '/api/applications'], (req, res) => {
    res.status(404).json({ error: 'not_found', message: `No such endpoint: ${req.method} ${req.path}` });
  });
  return app;
}
