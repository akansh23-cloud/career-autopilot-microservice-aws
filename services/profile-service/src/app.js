/* profile-service application composition: /profile/* (session-stored career
   profile) and /api/user/* (DB-backed cross-device state). */
import { createServiceApp } from '@career-autopilot/service-kit';
import { db } from '@career-autopilot/legacy-compat';
import { MongoOutbox } from '@career-autopilot/event-bus';
import { registerProfileRoutes } from './api/http/profile.routes.js';

export function buildApp() {
  const app = createServiceApp({ serviceName: 'profile-service' });
  const outbox = db.dbEnabled() ? new MongoOutbox({ mongoose: db.mongooseInstance?.() }) : null;
  registerProfileRoutes(app, { outbox });
  return app;
}
