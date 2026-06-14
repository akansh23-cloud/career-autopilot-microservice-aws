import { startService } from '@career-autopilot/service-kit';
import { buildApp } from './app.js';

const app = buildApp();
const envName = 'PROJECT_SERVICE_PORT';
startService(app, { serviceName: 'project-service', port: process.env[envName] || process.env.PORT || 4006 });
