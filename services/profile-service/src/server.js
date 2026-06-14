import { startService } from '@career-autopilot/service-kit';
import { buildApp } from './app.js';

const app = buildApp();
startService(app, { serviceName: 'profile-service', port: process.env.PROFILE_SERVICE_PORT || process.env.PORT || 4002 });
