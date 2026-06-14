/* support-service application composition: FAQs, grounded chat, tickets. */
import { createServiceApp } from '@career-autopilot/service-kit';
import { db } from '@career-autopilot/legacy-compat';
import { MongoOutbox } from '@career-autopilot/event-bus';
import { registerSupportRoutes } from './api/http/support.routes.js';

export function buildApp() {
  const app = createServiceApp({ serviceName: 'support-service' });
  const outbox = db.dbEnabled() ? new MongoOutbox({ mongoose: db.mongooseInstance?.() }) : null;
  registerSupportRoutes(app, { outbox });
  return app;
}
