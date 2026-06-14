import { startService } from '@career-autopilot/service-kit';
import { buildApp } from './app.js';

const app = buildApp();
const envName = 'TRACKER_SERVICE_PORT';
startService(app, { serviceName: 'tracker-service', port: process.env[envName] || process.env.PORT || 4005 });
