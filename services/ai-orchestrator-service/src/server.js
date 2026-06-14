import { startService } from '@career-autopilot/service-kit';
import { buildApp } from './app.js';

const app = buildApp();
const envName = 'AI_ORCHESTRATOR_SERVICE_PORT';
startService(app, { serviceName: 'ai-orchestrator-service', port: process.env[envName] || process.env.PORT || 4016 });
