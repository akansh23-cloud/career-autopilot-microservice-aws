/* admin-ops-service application composition: ops health/ready, admin error
   feed, admin user directory, DPDP account export + deletion. */
import { createServiceApp } from '@career-autopilot/service-kit';
import { db } from '@career-autopilot/legacy-compat';
import { MongoOutbox } from '@career-autopilot/event-bus';
import { registerAdminOpsRoutes } from './api/http/adminOps.routes.js';

export function buildApp() {
  const app = createServiceApp({ serviceName: 'admin-ops-service' });
  const outbox = db.dbEnabled() ? new MongoOutbox({ mongoose: db.mongooseInstance?.() }) : null;
  registerAdminOpsRoutes(app, { outbox });
  return app;
}
