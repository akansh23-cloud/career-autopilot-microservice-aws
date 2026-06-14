/* ai-orchestrator-service application composition.

   - registerAiProxyRoutes  → the verbatim public /ai/messages Anthropic proxy
     (byte-compatible with the monolith).
   - registerAiGatewayRoutes → the additive internal AI gateway
     (/internal/ai/json | complete | health) with provider chain, timeout,
     bounded retry and deterministic degradation.

   When AI_ORCHESTRATOR_URL is unset on the BFF, /ai stays on the monolith and
   the internal gateway simply isn't reachable — zero user-facing change. */
import { createServiceApp } from '@career-autopilot/service-kit';
import { registerAiProxyRoutes } from './api/http/aiProxy.routes.js';
import { registerAiGatewayRoutes } from './api/http/aiGateway.routes.js';

export function buildApp() {
  const app = createServiceApp({ serviceName: 'ai-orchestrator-service' });
  registerAiProxyRoutes(app);
  registerAiGatewayRoutes(app);
  return app;
}
