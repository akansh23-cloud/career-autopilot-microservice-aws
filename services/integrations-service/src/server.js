import { startService } from '@career-autopilot/service-kit';
import { buildApp } from './app.js';

const app = buildApp();
const envName = 'INTEGRATIONS_SERVICE_PORT';
startService(app, { serviceName: 'integrations-service', port: process.env[envName] || process.env.PORT || 4011 });
