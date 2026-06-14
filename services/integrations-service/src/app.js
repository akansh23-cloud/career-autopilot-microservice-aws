/* integrations-service application composition.

   The GitHub App webhook needs the EXACT raw bytes for HMAC verification — the
   same raw-body rule as the monolith (server.js line 99). Everything else is
   the standard service-kit pipeline. When INTEGRATIONS_SERVICE_URL is unset on
   the BFF, all /api/integrations/* traffic stays on the monolith. Admin-only
   credential management remains on the monolith (it is not integration-owned). */
import { createServiceApp } from '@career-autopilot/service-kit';
import { registerGithubIntegrationRoutes } from './api/http/githubIntegration.routes.js';

export function buildApp() {
  const app = createServiceApp({
    serviceName: 'integrations-service',
    rawBodyPaths: ['/api/integrations/github/webhook'],
  });
  registerGithubIntegrationRoutes(app);
  return app;
}
