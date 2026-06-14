import { startService } from '@career-autopilot/service-kit';
import { buildApp } from './app.js';

const app = buildApp();
const envName = 'JOBS_SERVICE_PORT';
startService(app, { serviceName: 'jobs-service', port: process.env[envName] || process.env.PORT || 4004 });
