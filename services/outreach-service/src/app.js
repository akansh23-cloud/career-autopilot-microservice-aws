/* outreach-service application composition: owns /contacts/* (contact finder,
   referral finder, provider status/diagnostics). Stateless — wraps compliant
   contact-data provider APIs (Hunter/Apollo/Snov/PDL/RocketReach/SerpAPI) with
   graceful degradation; no DB models of its own. Pipeline from service-kit. */
import { createServiceApp } from '@career-autopilot/service-kit';
import { registerContactsRoutes } from './api/http/contacts.routes.js';

export function buildApp() {
  const app = createServiceApp({ serviceName: 'outreach-service' });
  registerContactsRoutes(app);
  /* JSON 404 for unmatched owned routes — same shape as the monolith. */
  app.use(['/contacts'], (req, res) => {
    res.status(404).json({ error: 'not_found', message: `No such endpoint: ${req.method} ${req.path}` });
  });
  return app;
}
