/* notification-service application composition.

   notification-service is NOT a request/response product service — the monolith
   never had notification HTTP routes. Its job is to OWN the delivery logic +
   idempotency guard (src/domain/*) that the notification-worker consumes, and to
   expose an operator-facing outbox/delivery health surface. Delivery itself
   happens asynchronously in the worker off the transactional outbox. */
import { createServiceApp } from '@career-autopilot/service-kit';
import { registerNotificationRoutes } from './api/http/notifications.routes.js';

export function buildApp() {
  const app = createServiceApp({ serviceName: 'notification-service' });
  registerNotificationRoutes(app);
  return app;
}
