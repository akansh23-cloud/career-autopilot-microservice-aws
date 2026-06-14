import { startService } from '@career-autopilot/service-kit';
import { buildApp } from './app.js';

const app = buildApp();
startService(app, { serviceName: 'support-service', port: process.env.SUPPORT_SERVICE_PORT || process.env.PORT || 4013 });
