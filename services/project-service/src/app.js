/* project-service application composition.

   Mounts:
     - registerProjectCoreRoutes  → the inline Project OS / Studio / Creator
       handlers lifted verbatim into api/http/projectCore.routes.js.
     - the monolith's project route MODULES (project-intelligence, project-builder,
       architecture, workspace, project-store), imported byte-identical from
       @career-autopilot/legacy-engines and given their cross-cutting deps by
       injection — exactly as legacy/monolith/server.js wires them.

   No request/response shape, status code, auth rule or collection name changes.
   When PROJECT_SERVICE_URL is unset on the BFF, all of this stays on the monolith. */
import { createServiceApp } from '@career-autopilot/service-kit';
import { requireAuth, currentUser, generationLimiter } from '@career-autopilot/auth-sdk';
import {
  registerProjectIntelligenceRoutes,
  registerProjectBuilderRoutes,
  registerArchitectureRoutes,
  registerWorkspaceRoutes,
  registerProjectStoreRoutes,
} from '@career-autopilot/legacy-engines';
import { registerProjectCoreRoutes } from './api/http/projectCore.routes.js';
import * as projectRepo from './infrastructure/repositories/projectRepository.js';

export function buildApp() {
  const app = createServiceApp({ serviceName: 'project-service' });

  // Inline-extracted core routes (submit, skills, architecture/generate, creator, generate-*).
  registerProjectCoreRoutes(app);

  // Monolith route modules — same deps the monolith injects (server.js ~2691-2696).
  const deps = { requireAuth, currentUser, generationLimiter, db: projectRepo };
  registerProjectIntelligenceRoutes(app, deps);
  registerProjectBuilderRoutes(app, deps);
  registerArchitectureRoutes(app, deps);
  registerWorkspaceRoutes(app, deps);
  registerProjectStoreRoutes(app, deps);

  return app;
}
