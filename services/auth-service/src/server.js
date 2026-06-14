import { startService } from '@career-autopilot/service-kit';
import { buildApp } from './app.js';

const app = buildApp();
startService(app, { serviceName: 'auth-service', port: process.env.AUTH_SERVICE_PORT || process.env.PORT || 4001 });
