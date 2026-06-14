/* ============================================================================
   apps/bff — routing table (single source of truth for the public API surface)

   ORDERED, longest-prefix-first rules. Each rule maps a public path prefix
   (exactly what the frontend calls today) to an upstream env var. Any path
   not matched falls back to MONOLITH_URL — the strangler default that
   guarantees every legacy route keeps working until its service is cut over.

   Cutover lever: set the service's *_SERVICE_URL env var. Unset it (or set
   FORCE_MONOLITH=1) to roll the domain back to the monolith instantly with
   zero code change.

   `status` values mirror docs/api/API_COMPATIBILITY_MATRIX.md:
   migrated = handled by the extracted service when its URL is configured
   proxied  = intentionally remains on the monolith in this phase

   MERGE NOTE (Sprint A cleanup + Sprint B): every prefix below is owned by a
   service that ACTUALLY implements it (verified against each service's
   src/api/http/*.routes.js and the legacy-engines route modules they mount).
   There are no `pending` rules: Sprint A extracted resume/jobs/tracker/
   outreach/career-intelligence; Sprint B extracted project/marketplace/patent/
   integrations/ai-orchestrator. /api/inspirations + /api/roadmaps stay on the
   monolith because NO extracted service implements them.
   ============================================================================ */

export const SERVICE_ENV = {
  auth: 'AUTH_SERVICE_URL',
  profile: 'PROFILE_SERVICE_URL',
  resume: 'RESUME_SERVICE_URL',
  jobs: 'JOBS_SERVICE_URL',
  tracker: 'TRACKER_SERVICE_URL',
  outreach: 'OUTREACH_SERVICE_URL',
  project: 'PROJECT_SERVICE_URL',
  marketplace: 'MARKETPLACE_SERVICE_URL',
  patent: 'PATENT_SERVICE_URL',
  careerIntelligence: 'CAREER_INTELLIGENCE_SERVICE_URL',
  integrations: 'INTEGRATIONS_SERVICE_URL',
  billing: 'BILLING_SERVICE_URL',
  support: 'SUPPORT_SERVICE_URL',
  adminOps: 'ADMIN_OPS_SERVICE_URL',
  aiOrchestrator: 'AI_ORCHESTRATOR_SERVICE_URL',
  notification: 'NOTIFICATION_SERVICE_URL',
};

/* prefix → owning service key. Order matters: longest/most-specific first.
   `service: null` pins the path to the monolith explicitly (documented
   "proxied" status for this phase). */
export const ROUTE_RULES = [
  // ---- admin-ops-service (Phase 2 — extracted) -----------------------------
  { prefix: '/api/admin/users', service: 'adminOps', status: 'migrated' },
  { prefix: '/api/admin/errors', service: 'adminOps', status: 'migrated' },
  { prefix: '/api/account', service: 'adminOps', status: 'migrated' },
  { prefix: '/api/health', service: 'adminOps', status: 'migrated' },
  { prefix: '/api/ready', service: 'adminOps', status: 'migrated' },

  // ---- domain-owned admin paths stay with their domains (monolith for now) -
  { prefix: '/api/admin', service: null, status: 'proxied' }, // projects/verify, marketplace, inspirations, verification-queue, readiness-overview

  // ---- billing-service (Phase 2 — extracted) -------------------------------
  { prefix: '/api/payments', service: 'billing', status: 'migrated' },

  // ---- profile-service (Phase 2 — extracted) -------------------------------
  { prefix: '/api/user', service: 'profile', status: 'migrated' },
  { prefix: '/profile', service: 'profile', status: 'migrated' },

  // ---- auth-service (Phase 2 — extracted) ----------------------------------
  { prefix: '/auth', service: 'auth', status: 'migrated' },
  { prefix: '/apply', service: 'auth', status: 'migrated' }, // connector-token gated submit stub

  // ---- support-service (Phase 2 — extracted) -------------------------------
  { prefix: '/support', service: 'support', status: 'migrated' },

  // ---- Sprint A — extracted services (cut over: set *_SERVICE_URL) ---------
  { prefix: '/api/resume', service: 'resume', status: 'migrated' },
  { prefix: '/api/templates', service: 'resume', status: 'migrated' }, // incl. /api/templates/analyze-custom-template (resume-owned)
  { prefix: '/jobs', service: 'jobs', status: 'migrated' },
  { prefix: '/api/jobs', service: 'jobs', status: 'migrated' }, // no real routes; JSON 404 parity preserved by jobs-service boundary
  { prefix: '/opportunities', service: 'jobs', status: 'migrated' },
  { prefix: '/api/applications', service: 'tracker', status: 'migrated' },
  { prefix: '/dashboard', service: 'tracker', status: 'migrated' },
  { prefix: '/contacts', service: 'outreach', status: 'migrated' },
  { prefix: '/api/intelligence', service: 'careerIntelligence', status: 'migrated' },

  // ---- Sprint B — extracted services (cut over: set *_SERVICE_URL) ---------
  // project-service (Project OS / Studio / Creator). projectCore.routes.js owns
  // /api/projects, /api/skills (skill-XP ledger), /api/architecture/generate,
  // /api/creator/*; the project-intelligence / project-builder / architecture /
  // workspace / project-store route MODULES are mounted from legacy-engines.
  { prefix: '/api/projects', service: 'project', status: 'migrated' },
  { prefix: '/api/project-builder', service: 'project', status: 'migrated' },
  { prefix: '/api/project-intelligence', service: 'project', status: 'migrated' },
  { prefix: '/api/workspace', service: 'project', status: 'migrated' },
  { prefix: '/api/architecture', service: 'project', status: 'migrated' },
  { prefix: '/api/creator', service: 'project', status: 'migrated' },
  // /api/skills is PROJECT-owned (skill-XP ledger), NOT marketplace — see
  // project-service/projectCore.routes.js (GET /api/skills/xp + /verified).
  { prefix: '/api/skills', service: 'project', status: 'migrated' },
  // marketplace-service: marketplaceCore.routes.js implements real handlers for
  // ALL four prefixes (listings, /api/network/*, /api/recruiter/candidates,
  // /api/readiness).
  { prefix: '/api/marketplace', service: 'marketplace', status: 'migrated' },
  { prefix: '/api/network', service: 'marketplace', status: 'migrated' },
  { prefix: '/api/recruiter', service: 'marketplace', status: 'migrated' },
  { prefix: '/api/readiness', service: 'marketplace', status: 'migrated' },
  // patent-service: patentCore.routes.js owns /api/patent + /api/patents;
  // /api/problem-intelligence is mounted from the legacy-engines route module.
  { prefix: '/api/patent', service: 'patent', status: 'migrated' },
  { prefix: '/api/patents', service: 'patent', status: 'migrated' },
  { prefix: '/api/problem-intelligence', service: 'patent', status: 'migrated' },
  // integrations-service: githubIntegration.routes.js owns /api/integrations/*
  // (raw-body webhook proxied unparsed for HMAC verification).
  { prefix: '/api/integrations', service: 'integrations', status: 'migrated' },
  // ai-orchestrator-service: aiProxy.routes.js owns the public /ai/messages
  // proxy (the internal /internal/ai/* gateway is not a public BFF prefix).
  { prefix: '/ai', service: 'aiOrchestrator', status: 'migrated' },

  // ---- monolith-owned (proxied): NOT implemented by any extracted service --
  // /api/inspirations + /api/roadmaps are inspirations/project-domain inline
  // routes on the monolith. career-intelligence-service implements ONLY
  // /api/intelligence/*, so these are pinned to the monolith and must never be
  // routed to it (they would 404). They stay `proxied` until a service owns them.
  { prefix: '/api/inspirations', service: null, status: 'proxied' },
  { prefix: '/api/roadmaps', service: null, status: 'proxied' },
  // notification-service owns async delivery + idempotency only — it has NO
  // public product routes (only /internal/notifications/*), so there is
  // intentionally no ROUTE_RULES entry for it.

  // ---- legacy health endpoints stay on the monolith ------------------------
  { prefix: '/health', service: null, status: 'proxied' },
];

/* Resolve the rule + concrete upstream for a request path.
   - migrated rules route to the service URL ONLY if the operator has set it
     (zero-risk default); otherwise they fall back to the monolith.
   - FORCE_MONOLITH=1 sends everything to the monolith (instant rollback). */
export function resolveUpstream(pathname, env = process.env) {
  const monolith = env.MONOLITH_URL || 'http://localhost:3000';
  if (env.FORCE_MONOLITH === '1') return { upstream: monolith, rule: null, target: 'monolith(forced)' };
  for (const rule of ROUTE_RULES) {
    if (pathname === rule.prefix || pathname.startsWith(rule.prefix + '/')
        || (pathname.startsWith(rule.prefix) && /[?]/.test(pathname[rule.prefix.length] || ''))) {
      if (!rule.service) return { upstream: monolith, rule, target: 'monolith' };
      const url = env[SERVICE_ENV[rule.service]];
      if (url) return { upstream: url, rule, target: rule.service };
      return { upstream: monolith, rule, target: 'monolith(fallback)' };
    }
  }
  return { upstream: monolith, rule: null, target: 'monolith(default)' };
}
