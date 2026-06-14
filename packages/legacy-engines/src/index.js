/* ============================================================================
   @career-autopilot/legacy-engines — engine-layer strangler bridge.

   Sibling of @career-autopilot/legacy-compat. Where legacy-compat carries the
   monolith's DATA layer (db.js / access.js / paymentsStore.js) so extracted
   services can talk to the same MongoDB collections, this package carries the
   monolith's deterministic ENGINE + route-handler-module layer so extracted
   services can run the SAME domain logic without forking it 6 ways.

   What lives here (all byte-identical copies of legacy/monolith/server/*):
     - server/routes/*Routes.js   — registerXxxRoutes(app, deps) modules. They
       take their cross-cutting deps (requireAuth, currentUser, limiters, db)
       by injection, so a service mounts them on its own app unchanged.
     - server/services/*          — projectIntelligence, problemIntelligence,
       synthesisIntelligence, innovationMemory, collectiveIntelligence,
       projectBuilder engines.
     - server/utils/*             — architecture, codegen, starterPack,
       workspace, patent*, idea*, marketplace, readiness, skillVerification,
       githubIntegration engines.
     - server/modules/*           — inspirations.

   Rules (same as legacy-compat):
     - Nothing new is authored here. The tree only SHRINKS: as each domain grows
       service-owned logic in Phase 6, the corresponding files are deleted here.
     - The single non-copy file is src/db.js, a re-export shim that re-points the
       engines' `../../../db.js` import at legacy-compat so there is ONE Mongo pool.
     - The monolith copy under legacy/monolith/server/* remains the original and
       is untouched (verified byte-identical at extraction time).

   Convenience re-exports below cover the registration functions and engines
   that the Sprint B services consume. Services may also deep-import via the
   subpath exports (e.g. '@career-autopilot/legacy-engines/utils/patentEngine.js').
   ============================================================================ */

// --- route registration modules (app, deps) -> mounts handlers verbatim ------
export { registerProjectIntelligenceRoutes } from './server/routes/projectIntelligenceRoutes.js';
export { registerProjectBuilderRoutes } from './server/routes/projectBuilderRoutes.js';
export { registerArchitectureRoutes } from './server/routes/architectureRoutes.js';
export { registerWorkspaceRoutes } from './server/routes/workspaceRoutes.js';
export { registerProjectStoreRoutes } from './server/routes/projectStoreRoutes.js';
export { registerProblemIntelligenceRoutes } from './server/routes/problemIntelligenceRoutes.js';

// --- engines used by inline-handler extractions ------------------------------
export { verifyProjectSubmission, levelForXp } from './server/utils/skillVerificationEngine.js';
export { generateArchitecture, ARCH_LEVELS } from './server/utils/architectureEngine.js';
export { generateArchitectureSpec } from './server/utils/architecture/index.js';
export { computeMarketplaceScore, sortComparator, LISTING_TYPES, LISTING_CTAS } from './server/utils/marketplaceEngine.js';
export { computeReadiness, READINESS_CATEGORIES } from './server/utils/readinessEngine.js';
export { buildInspirations, generateProjectBlueprint } from './server/modules/inspirations/index.js';

// patent engines
export { assessPatentReadiness, priorArtKeywords, inventionDisclosureDraft, PATENT_STATUSES, PATENT_DISCLAIMER } from './server/utils/patentEngine.js';
export { scorePatentIdea } from './server/utils/patentScoringEngine.js';
export { generateIdeasDeterministic, normalizeAIIdea, buildGenerationPrompt } from './server/utils/ideaGenerationEngine.js';
export { strengthenIdea } from './server/utils/ideaStrengtheningEngine.js';
export { priorArtPlan } from './server/utils/priorArtEngine.js';
export { generateDisclosure, convertToProject, PATENT_OS_DISCLAIMER } from './server/utils/disclosureEngine.js';
export { getUserPatentMemory, buildGenerationContext, suggestNextActions } from './server/utils/patentMemoryEngine.js';
export { searchLivePriorArt } from './server/services/problemIntelligence/livePriorArtService.js';

// synthesis bridge (shared by project + patent conversion)
export { ensureProjectPackage, normalizeProjectPackage, toPatentOsPayload, extractTechnicalMechanism, extractEvidenceConfidence } from './server/services/synthesisIntelligence/integrationBridge.js';

// github integration engine (integrations-service)
export * as githubIntegrationEngine from './server/utils/githubIntegrationEngine.js';

// AI providers (ai-orchestrator-service)
export { getAIProvider } from './server/services/problemIntelligence/ai/aiProvider.js';
export { piConfig, resolveActiveProvider } from './server/services/problemIntelligence/config.js';
