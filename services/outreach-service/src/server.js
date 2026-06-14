import { startService } from '@career-autopilot/service-kit';
import { buildApp } from './app.js';

const app = buildApp();
const envName = 'OUTREACH_SERVICE_PORT';
startService(app, { serviceName: 'outreach-service', port: process.env[envName] || process.env.PORT || 4010 });
