/* billing-service application composition. The webhook path needs the EXACT
   raw bytes for HMAC verification — same raw-body rule as monolith line 97. */
import { createServiceApp } from '@career-autopilot/service-kit';
import { db } from '@career-autopilot/legacy-compat';
import { MongoOutbox } from '@career-autopilot/event-bus';
import { registerPaymentRoutes } from './api/http/payments.routes.js';

export function buildApp() {
  const app = createServiceApp({
    serviceName: 'billing-service',
    rawBodyPaths: ['/api/payments/webhook'],
  });
  const outbox = db.dbEnabled() ? new MongoOutbox({ mongoose: db.mongooseInstance?.() }) : null;
  registerPaymentRoutes(app, { outbox });
  return app;
}
