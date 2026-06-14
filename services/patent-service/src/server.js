import { startService } from '@career-autopilot/service-kit';
import { buildApp } from './app.js';

const app = buildApp();
const envName = 'PATENT_SERVICE_PORT';
startService(app, { serviceName: 'patent-service', port: process.env[envName] || process.env.PORT || 4008 });
