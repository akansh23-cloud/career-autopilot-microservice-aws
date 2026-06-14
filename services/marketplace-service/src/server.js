import { startService } from '@career-autopilot/service-kit';
import { buildApp } from './app.js';

const app = buildApp();
const envName = 'MARKETPLACE_SERVICE_PORT';
startService(app, { serviceName: 'marketplace-service', port: process.env[envName] || process.env.PORT || 4007 });
