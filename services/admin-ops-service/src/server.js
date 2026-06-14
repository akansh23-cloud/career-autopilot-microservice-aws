import { startService } from '@career-autopilot/service-kit';
import { buildApp } from './app.js';

const app = buildApp();
startService(app, { serviceName: 'admin-ops-service', port: process.env.ADMIN_OPS_SERVICE_PORT || process.env.PORT || 4014 });
