/* auth-service application composition. Builds the monolith-equivalent
   pipeline (service-kit) and registers the routes this service owns:
   /auth/* (Google + connector OAuth + dev login + me/logout/status/config)
   and /apply/:provider/submit. */
import { createServiceApp } from '@career-autopilot/service-kit';
import { db } from '@career-autopilot/legacy-compat';
import { MongoOutbox } from '@career-autopilot/event-bus';
import { registerGoogleAuthRoutes } from './api/http/google.routes.js';
import { registerConnectorRoutes } from './api/http/connectors.routes.js';
import { registerApplyRoutes } from './api/http/apply.routes.js';

export function buildApp() {
  const app = createServiceApp({ serviceName: 'auth-service' });
  const outbox = db.dbEnabled()
    ? new MongoOutbox({ mongoose: db.mongooseInstance?.() })
    : null;
  registerGoogleAuthRoutes(app, { outbox });
  registerConnectorRoutes(app);
  registerApplyRoutes(app);
  return app;
}
