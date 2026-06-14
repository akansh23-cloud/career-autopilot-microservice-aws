/* patent-service application composition.

   Mounts the Patent OS inline handlers (verbatim in patentCore.routes.js) and
   the monolith's Innovation & Patent Intelligence route module
   (/api/problem-intelligence/*) byte-identical from legacy-engines, wired with
   the same injected deps the monolith uses (server.js ~2690). No behavior,
   shape, status-code, auth or collection-name changes. When PATENT_SERVICE_URL
   is unset on the BFF, all of this stays on the monolith. */
import { createServiceApp } from '@career-autopilot/service-kit';
import { requireAuth, currentUser, generationLimiter, persistenceStatus } from '@career-autopilot/auth-sdk';
import { registerProblemIntelligenceRoutes } from '@career-autopilot/legacy-engines';
import { registerPatentCoreRoutes } from './api/http/patentCore.routes.js';
import * as patentRepo from './infrastructure/repositories/patentRepository.js';

export function buildApp() {
  const app = createServiceApp({ serviceName: 'patent-service' });
  registerPatentCoreRoutes(app);
  registerProblemIntelligenceRoutes(app, {
    requireAuth, currentUser, generationLimiter, persistenceStatus, db: patentRepo,
  });
  return app;
}
