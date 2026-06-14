import { startService } from '@career-autopilot/service-kit';
import { buildApp } from './app.js';

const app = buildApp();
startService(app, { serviceName: 'billing-service', port: process.env.BILLING_SERVICE_PORT || process.env.PORT || 4012 });
