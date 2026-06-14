/* marketplace-service application composition. Project Marketplace, Readiness,
   Recruiter candidates and the Networking / Referral OS. All scoring is
   deterministic (engines from legacy-engines); plan/role from legacy-compat.
   No behavior, shape, status-code, auth or collection-name changes. When
   MARKETPLACE_SERVICE_URL is unset on the BFF, all of this stays on the monolith. */
import { createServiceApp } from '@career-autopilot/service-kit';
import { registerMarketplaceCoreRoutes } from './api/http/marketplaceCore.routes.js';

export function buildApp() {
  const app = createServiceApp({ serviceName: 'marketplace-service' });
  registerMarketplaceCoreRoutes(app);
  return app;
}
