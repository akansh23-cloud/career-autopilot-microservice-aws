/* resume-service application composition: owns /api/resume/* (save-analysis,
   analyze, tailor, versions, ats-audit, jd-match) and
   /api/templates/analyze-custom-template. Deterministic scoring is owned by
   the vendored engine; AI only explains. Pipeline (session/CSRF/limiters/
   DB-readiness) from service-kit is identical to the monolith. */
import { createServiceApp } from '@career-autopilot/service-kit';
import { requireAuth, currentUser, generationLimiter } from '@career-autopilot/auth-sdk';
import { registerResumeRoutes } from './api/http/resume.routes.js';
import { registerResumeOsRoutes } from './api/http/resumeOs.routes.js';
import * as db from './infrastructure/repositories/resumeRepository.js';

export function buildApp() {
  const app = createServiceApp({ serviceName: 'resume-service' });
  registerResumeRoutes(app);
  // resumeOsRoutes is a register-style module (verbatim from the monolith) and
  // takes its collaborators as deps — same db facade, same auth/limiter.
  registerResumeOsRoutes(app, { requireAuth, currentUser, generationLimiter, db });
  /* JSON 404 for unmatched owned routes — same shape as the monolith. */
  app.use(['/api/resume', '/api/templates'], (req, res) => {
    res.status(404).json({ error: 'not_found', message: `No such endpoint: ${req.method} ${req.path}` });
  });
  return app;
}
