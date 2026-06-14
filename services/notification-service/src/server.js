import { startService } from '@career-autopilot/service-kit';
import { buildApp } from './app.js';

const app = buildApp();
const envName = 'NOTIFICATION_SERVICE_PORT';
startService(app, { serviceName: 'notification-service', port: process.env[envName] || process.env.PORT || 4015 });
