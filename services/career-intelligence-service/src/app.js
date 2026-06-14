/* career-intelligence-service application composition: owns /api/intelligence/*
   (the collective-knowledge search across free public APIs, plus the
   create-project / send-to-patent / resume-output / save-memory bridges and
   source status). The route module and its full deterministic engine closure
   (collectiveIntelligence, innovationMemory, synthesisIntelligence,
   projectIntelligence, workspace, architecture) were vendored BYTE-IDENTICAL
   from the monolith under src/legacy/. Pipeline from service-kit is identical.

   NOTE: /api/inspirations and /api/roadmaps are NOT owned here — those inline
   monolith routes belong to the inspirations/project domain and are kept on
   the monolith by the BFF (see SPRINT_A report). This service implements
   exactly the /api/intelligence/* prefix. */
import { createServiceApp } from '@career-autopilot/service-kit';
import { requireAuth, currentUser, generationLimiter } from '@career-autopilot/auth-sdk';
import { registerCareerIntelligenceRoutes } from './legacy/server/routes/careerIntelligenceRoutes.js';
import * as db from './infrastructure/repositories/careerIntelligenceRepository.js';

export function buildApp() {
  const app = createServiceApp({ serviceName: 'career-intelligence-service' });
  registerCareerIntelligenceRoutes(app, { requireAuth, currentUser, generationLimiter, db });
  /* JSON 404 for unmatched owned routes — same shape as the monolith. */
  app.use(['/api/intelligence'], (req, res) => {
    res.status(404).json({ error: 'not_found', message: `No such endpoint: ${req.method} ${req.path}` });
  });
  return app;
}
