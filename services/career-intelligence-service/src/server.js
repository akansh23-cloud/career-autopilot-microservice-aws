import { startService } from '@career-autopilot/service-kit';
import { buildApp } from './app.js';

const app = buildApp();
const envName = 'CAREER_INTELLIGENCE_SERVICE_PORT';
startService(app, { serviceName: 'career-intelligence-service', port: process.env[envName] || process.env.PORT || 4009 });
