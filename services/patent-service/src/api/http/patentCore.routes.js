/* ============================================================================
   patent-service — Patent OS HTTP routes.

   Handler bodies lifted VERBATIM from legacy/monolith/server.js (~2329-2677).
   Paths, request/response shapes and status codes unchanged. Deterministic
   patent engines (readiness, scoring, idea generation/strengthening, prior-art
   planning, disclosure, patent memory) come from @career-autopilot/legacy-engines
   (monolith server/utils + services copied byte-identical). AI only enriches
   prose; scores are deterministic and known limitations are preserved as-is.

   Route groups owned here:
     POST/GET/DELETE /api/patent/assess | records | records/:id | dashboard
     /api/patents/dashboard
     /api/patents/ideas (+ /:id GET/PATCH/DELETE)
     /api/patents/ideas/:id/strengthen | score | prior-art-plan | prior-art (POST/GET)
                          | disclosure (POST/GET) | convert-to-project | feedback
     /api/patents/prior-art/:recordId (DELETE)
     /api/patents/pipeline | activity | disclosures

   The /api/problem-intelligence/* group (Innovation & Patent Intelligence OS)
   is mounted in app.js from its monolith route module via legacy-engines.
   ============================================================================ */
import { requireAuth, currentUser, generationLimiter, persistenceStatus } from '@career-autopilot/auth-sdk';
import {
  validateBody, patentAssessSchema, patentRecordSchema,
  patentIdeaGenerateSchema, patentIdeaPatchSchema, priorArtRecordSchema, patentFeedbackSchema,
} from '@career-autopilot/validation';
import { logger } from '@career-autopilot/logger';
import {
  assessPatentReadiness, priorArtKeywords, inventionDisclosureDraft, PATENT_STATUSES, PATENT_DISCLAIMER,
  scorePatentIdea, generateIdeasDeterministic, normalizeAIIdea, buildGenerationPrompt,
  strengthenIdea, priorArtPlan, generateDisclosure, convertToProject, PATENT_OS_DISCLAIMER,
  getUserPatentMemory, buildGenerationContext, suggestNextActions, searchLivePriorArt,
  ensureProjectPackage, normalizeProjectPackage, extractTechnicalMechanism, extractEvidenceConfidence,
  generateArchitectureSpec,
} from '@career-autopilot/legacy-engines';
import * as db from '../../infrastructure/repositories/patentRepository.js';

export function registerPatentCoreRoutes(app) {
  /* ---- AI helpers (verbatim from monolith) ---- */
async function anthropicJSON(prompt, max_tokens = 1500) {
  const key = process.env.ANTHROPIC_API_KEY;
  if (!key) return null;
  try {
    const r = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-api-key': key, 'anthropic-version': '2023-06-01' },
      body: JSON.stringify({ model: 'claude-sonnet-4-20250514', max_tokens, messages: [{ role: 'user', content: prompt }] }),
    });
    if (!r.ok) return null;
    const data = await r.json().catch(() => null);
    const text = (data?.content || []).filter((b) => b.type === 'text').map((b) => b.text).join('\n');
    return text || null;
  } catch { return null; }
}
function parseJSONLoose(text) {
  if (!text) return null;
  const m = text.match(/[\[{][\s\S]*[\]}]/);
  if (!m) return null;
  try { return JSON.parse(m[0]); } catch { return null; }
}

  /* ---- route handlers (verbatim from monolith) ---- */
app.post('/api/patent/assess', requireAuth, generationLimiter, validateBody(patentAssessSchema), async (req, res) => {
  try {
    const project = req.body || {};
    const assessment = assessPatentReadiness(project);
    const priorArt = priorArtKeywords(project);
    const disclosure = inventionDisclosureDraft(project);

    /* Architecture Diagram OS (additive): a simplified, figure-ready patent
       diagram from the same deterministic engine — system modules, data
       transformation flow, decision engine, storage/indexing and feedback
       loop. It supports a disclosure only; it is NOT a patentability claim.
       If the engine ever fails, the patent response is unaffected. */
    let patentFigure = null;
    try {
      const figPkg = generateArchitectureSpec(
        { title: project.title || 'Invention', description: `${project.problemStatement || ''} ${project.technicalSolution || project.summary || ''}`, techStack: project.skillsCovered || project.skills || [] },
        { diagramTypes: ['patentFigure'] }
      );
      const figView = figPkg.architectureSpec.views.find((v) => v.type === 'patentFigure') || null;
      if (figView) patentFigure = { view: figView, mermaid: figPkg.mermaidViews.patentFigure || '', spec: figPkg.architectureSpec };
    } catch (figErr) {
      logger.warn('Patent figure generation failed (assessment unaffected)', { message: figErr.message });
    }
    let narrative = '';
    if (project.enrich && process.env.ANTHROPIC_API_KEY) {
      const prompt = `You are a patent-readiness assistant (NOT a lawyer; never claim patentability). The readiness score (${assessment.patentReadinessScore}/100), classification and risks are ALREADY decided — do NOT change them. Write 2 short paragraphs explaining the novelty angle and recommended next steps. Plain text only.\nPROJECT: ${JSON.stringify({ title: project.title, problem: project.problemStatement, solution: project.technicalSolution }).slice(0, 1500)}`;
      const text = await anthropicJSON(prompt, 700);
      if (text && typeof text === 'string') narrative = text.slice(0, 2000);
    }
    res.json({ ok: true, assessment, priorArt, disclosure, narrative, patentFigure, disclaimer: PATENT_DISCLAIMER, statuses: PATENT_STATUSES, db: db.dbEnabled() });
  } catch (err) {
    logger.error('Patent assess failed', { message: err.message });
    res.status(500).json({ error: 'patent_failed', message: 'Could not run the patent assessment.' });
  }
});

app.get('/api/patent/records', requireAuth, async (req, res) => {
  const u = currentUser(req);
  const records = await db.listPatentRecords({ userId: u?.id, email: u?.email });
  res.json({ ok: true, records, statuses: PATENT_STATUSES, disclaimer: PATENT_DISCLAIMER, db: db.dbEnabled() });
});

app.post('/api/patent/records', requireAuth, validateBody(patentRecordSchema), async (req, res) => {
  const u = currentUser(req);
  const result = await db.savePatentRecord({ userId: u?.id, email: u?.email, record: req.body });
  res.status(persistenceStatus(result)).json({ ok: result.ok, id: result.id || null, db: db.dbEnabled(), result });
});

app.delete('/api/patent/records/:id', requireAuth, async (req, res) => {
  const u = currentUser(req);
  const result = await db.deletePatentRecord({ userId: u?.id, email: u?.email, id: req.params.id });
  res.status(persistenceStatus(result)).json({ ok: result.ok, db: db.dbEnabled(), result });
});

app.get('/api/patent/dashboard', requireAuth, async (req, res) => {
  const u = currentUser(req);
  const stats = await db.patentDashboard({ userId: u?.id, email: u?.email });
  res.json({ ok: true, stats, disclaimer: PATENT_DISCLAIMER, db: db.dbEnabled() });
});

/* ============================================================
   PATENT OS  (invention intelligence — NOT legal advice)
   ------------------------------------------------------------
   Plural /api/patents/* namespace. Deterministic engines own all scoring;
   AI (when ANTHROPIC_API_KEY is set) only drafts idea prose and is validated
   + re-scored before save. Every route is auth-gated and user-isolated.
   ============================================================ */
async function patentMemoryFor(u) {
  const [ideas, feedback] = await Promise.all([
    db.listPatentIdeas({ userId: u?.id, email: u?.email, filters: { archived: 'all' } }),
    db.listPatentFeedback({ userId: u?.id, email: u?.email }),
  ]);
  return { ideas, feedback, memory: getUserPatentMemory({ ideas, feedback }) };
}

/* Dashboard: totals + pipeline + recent activity + next actions + memory. */
app.get('/api/patents/dashboard', requireAuth, async (req, res) => {
  try {
    const u = currentUser(req);
    const [dash, activity, { ideas, memory }] = await Promise.all([
      db.patentOsDashboard({ userId: u?.id, email: u?.email }),
      db.listPatentActivity({ userId: u?.id, email: u?.email, limit: 15 }),
      patentMemoryFor(u),
    ]);
    res.json({ ok: true, ...dash, activity, nextActions: suggestNextActions({ ideas }), memory, disclaimer: PATENT_OS_DISCLAIMER, db: db.dbEnabled() });
  } catch (err) {
    logger.error('Patent OS dashboard failed', { message: err.message });
    res.status(500).json({ error: 'patent_os_failed', message: 'Could not load the Patent OS dashboard.' });
  }
});

/* Generate ideas (AI when available, deterministic fallback otherwise). Saves them. */
app.post('/api/patents/ideas/generate', requireAuth, generationLimiter, validateBody(patentIdeaGenerateSchema), async (req, res) => {
  try {
    const u = currentUser(req);
    const input = req.body || {};
    const count = Math.min(10, Math.max(1, input.count || 6));
    const { memory } = await patentMemoryFor(u);
    const { context, why } = buildGenerationContext(memory, input.domain);

    let ideas = [];
    let usedAI = false;
    if (input.useAI !== false && process.env.ANTHROPIC_API_KEY) {
      try {
        const out = parseJSONLoose(await anthropicJSON(buildGenerationPrompt(input, count, context), 3000));
        const rawList = Array.isArray(out?.ideas) ? out.ideas : [];
        ideas = rawList.map((r) => normalizeAIIdea(r, input)).filter(Boolean);
        usedAI = ideas.length > 0;
      } catch { /* fall through to deterministic */ }
    }
    if (!ideas.length) ideas = generateIdeasDeterministic(input, count);

    /* Synthesis Intelligence input layer: build one deterministic project
       package from the generation query (domain/problem/technology/goal),
       then use it to (a) fill thin technical mechanisms, (b) attach a
       buildable-project framing + evidence confidence to each idea, and
       (c) feed Patent OS scoring with stronger, source-aware input.
       Patent OS remains the IP evaluator; conservative language only. */
    let synthPkg = null;
    try {
      const ensured = await ensureProjectPackage({
        query: [input.domain, input.problem, input.technology, input.goal].filter(Boolean).join(' '),
        idea: { domain: input.domain || '', technology: input.technology || '', targetUser: input.targetUser || '', problemStatement: input.problem || '' },
      });
      synthPkg = ensured.pkg;
    } catch { synthPkg = null; }
    const evidenceConfidence = synthPkg ? extractEvidenceConfidence(synthPkg) : null;

    // Attach full score (factors + suggestions + risks) to each before saving.
    ideas = ideas.map((i) => {
      const idea = { ...i };
      if (synthPkg) {
        if (String(idea.technicalMechanism || '').length < 60) {
          const mech = extractTechnicalMechanism(synthPkg);
          if (mech) idea.technicalMechanism = mech;
        }
        idea.synthesis = {
          domain: synthPkg.classification?.domain || '',
          technicalMechanism: extractTechnicalMechanism({ ...idea, projectPackage: synthPkg }),
          ipReadinessAngle: synthPkg.buildBrief?.ipReadinessAngle || '',
          ipAnalysisAppropriate: synthPkg.classification?.ipAnalysisAppropriate !== false,
          evidenceConfidence,
          buildableProjectFraming: synthPkg.summary || '',
          qualityWarnings: (synthPkg.quality?.warnings || []).slice(0, 5),
        };
      }
      const sc = scorePatentIdea(idea, { projectPackage: synthPkg });
      return { ...idea, score: { ...sc.factors, overall: sc.overall, grade: sc.grade, riskLevel: sc.riskLevel }, riskWarnings: sc.reasons.filter((r) => /generic|business|weak|crowded|community|evidence|review/i.test(r)), strengtheningSuggestions: sc.improvementSuggestions };
    });

    const saved = await db.createPatentIdeas({ userId: u?.id, email: u?.email, ideas, generationWhy: why });
    res.status(persistenceStatus(saved)).json({ ok: saved.ok, ideas: saved.ideas || ideas, usedAI, generationWhy: why, source: usedAI ? 'ai' : 'deterministic', disclaimer: PATENT_OS_DISCLAIMER, db: db.dbEnabled() });
  } catch (err) {
    logger.error('Patent idea generation failed', { message: err.message });
    res.status(500).json({ error: 'generate_failed', message: 'Could not generate ideas.' });
  }
});

app.get('/api/patents/ideas', requireAuth, async (req, res) => {
  const u = currentUser(req);
  const filters = { status: req.query.status || '', domain: req.query.domain || '', minScore: req.query.minScore || '', search: req.query.search || '', archived: req.query.archived === '1' ? true : (req.query.archived === 'all' ? 'all' : false) };
  const ideas = await db.listPatentIdeas({ userId: u?.id, email: u?.email, filters });
  res.json({ ok: true, ideas, db: db.dbEnabled() });
});

app.get('/api/patents/ideas/:id', requireAuth, async (req, res) => {
  const u = currentUser(req);
  const idea = await db.getPatentIdea({ userId: u?.id, email: u?.email, id: req.params.id });
  if (!idea) return res.status(404).json({ error: 'not_found', message: 'Idea not found.' });
  const [priorArt, disclosure] = await Promise.all([
    db.listPriorArtRecords({ userId: u?.id, email: u?.email, ideaId: req.params.id }),
    db.getPatentDisclosure({ userId: u?.id, email: u?.email, ideaId: req.params.id }),
  ]);
  res.json({ ok: true, idea, priorArt, disclosure, disclaimer: PATENT_OS_DISCLAIMER, db: db.dbEnabled() });
});

app.patch('/api/patents/ideas/:id', requireAuth, validateBody(patentIdeaPatchSchema), async (req, res) => {
  const u = currentUser(req);
  // Re-score if any inventive field changed.
  let patch = { ...req.body };
  const inventive = ['title', 'problem', 'proposedSolution', 'technicalMechanism', 'inputData', 'processingLogic', 'outputResult', 'feedbackLoop', 'noveltyAngle', 'marketUseCase'];
  if (inventive.some((k) => k in patch)) {
    const current = await db.getPatentIdea({ userId: u?.id, email: u?.email, id: req.params.id });
    if (current) {
      const sc = scorePatentIdea({ ...current, ...patch });
      patch.score = { ...sc.factors, overall: sc.overall, grade: sc.grade, riskLevel: sc.riskLevel };
      patch.strengtheningSuggestions = sc.improvementSuggestions;
    }
  }
  const result = await db.updatePatentIdea({ userId: u?.id, email: u?.email, id: req.params.id, patch, versionNote: req.body?.status ? '' : 'Edited fields' });
  res.status(persistenceStatus(result)).json({ ok: result.ok, idea: result.idea || null, db: db.dbEnabled() });
});

app.delete('/api/patents/ideas/:id', requireAuth, async (req, res) => {
  const u = currentUser(req);
  const result = await db.deletePatentIdea({ userId: u?.id, email: u?.email, id: req.params.id });
  res.status(persistenceStatus(result)).json({ ok: result.ok, archived: !!result.archived, deleted: !!result.deleted, db: db.dbEnabled() });
});

/* Recover the synthesis project package for a stored patent idea:
   prefer the saved `synthesis` block (normalized, gaps filled with
   warnings), else enrich the legacy idea on the fly. Best-effort —
   returns null rather than failing the route. */
async function patentSynthesisPackage(idea) {
  try {
    const fromStored = idea?.synthesis ? normalizeProjectPackage(idea.synthesis) : null;
    if (fromStored) return fromStored;
    const { pkg } = await ensureProjectPackage({ patentIdea: idea });
    return pkg;
  } catch { return null; }
}

/* Strengthen: deterministic upgrade + new version entry. */
app.post('/api/patents/ideas/:id/strengthen', requireAuth, generationLimiter, async (req, res) => {
  const u = currentUser(req);
  const idea = await db.getPatentIdea({ userId: u?.id, email: u?.email, id: req.params.id });
  if (!idea) return res.status(404).json({ error: 'not_found', message: 'Idea not found.' });
  const priorArt = await db.listPriorArtRecords({ userId: u?.id, email: u?.email, ideaId: req.params.id });
  const projectPackage = await patentSynthesisPackage(idea);
  const result = strengthenIdea(idea, { priorArtRecords: priorArt, projectPackage });
  const sc = scorePatentIdea(result.idea, { priorArtRecords: priorArt, projectPackage });
  const patch = {
    title: result.idea.title, proposedSolution: result.idea.proposedSolution, technicalMechanism: result.idea.technicalMechanism,
    inputData: result.idea.inputData, processingLogic: result.idea.processingLogic, outputResult: result.idea.outputResult,
    feedbackLoop: result.idea.feedbackLoop, noveltyAngle: result.idea.noveltyAngle, marketUseCase: result.idea.marketUseCase,
    tags: result.idea.tags, status: idea.status === 'raw_idea' ? 'refining' : idea.status,
    score: { ...sc.factors, overall: sc.overall, grade: sc.grade, riskLevel: sc.riskLevel },
    strengtheningSuggestions: sc.improvementSuggestions,
  };
  const saved = await db.updatePatentIdea({ userId: u?.id, email: u?.email, id: req.params.id, patch, versionNote: `Strengthened: ${result.scoreBefore}→${result.scoreAfter}. ${result.changes.slice(0, 3).join(' ')}` });
  if (db.dbEnabled()) { try { await db.listPatentActivity; } catch { /* */ } }
  res.status(persistenceStatus(saved)).json({ ok: saved.ok, idea: saved.idea || null, result, db: db.dbEnabled() });
});

/* Re-score on demand. */
app.post('/api/patents/ideas/:id/score', requireAuth, async (req, res) => {
  const u = currentUser(req);
  const idea = await db.getPatentIdea({ userId: u?.id, email: u?.email, id: req.params.id });
  if (!idea) return res.status(404).json({ error: 'not_found', message: 'Idea not found.' });
  const priorArt = await db.listPriorArtRecords({ userId: u?.id, email: u?.email, ideaId: req.params.id });
  const projectPackage = await patentSynthesisPackage(idea);
  const sc = scorePatentIdea(idea, { priorArtRecords: priorArt, projectPackage });
  await db.updatePatentIdea({ userId: u?.id, email: u?.email, id: req.params.id, patch: { score: { ...sc.factors, overall: sc.overall, grade: sc.grade, riskLevel: sc.riskLevel }, strengtheningSuggestions: sc.improvementSuggestions } });
  res.json({ ok: true, score: sc, evidenceConfidence: projectPackage ? extractEvidenceConfidence(projectPackage) : null, db: db.dbEnabled() });
});

/* Prior-art search plan (suggestions only) — saved onto the idea. */
app.post('/api/patents/ideas/:id/prior-art-plan', requireAuth, generationLimiter, async (req, res) => {
  const u = currentUser(req);
  const idea = await db.getPatentIdea({ userId: u?.id, email: u?.email, id: req.params.id });
  if (!idea) return res.status(404).json({ error: 'not_found', message: 'Idea not found.' });
  const projectPackage = await patentSynthesisPackage(idea);
  const plan = priorArtPlan(idea, { projectPackage });
  /* Live prior-art (Phase 3, optional + degradable): when the public
     Google Patents / Crossref endpoints answer in time, attach the top 5
     as candidate prior art to review — titles/links only, explicitly
     labeled unverified. Offline, rate-limited or NODE_ENV=test → the
     service skips silently and the deterministic plan stands alone. */
  try {
    const live = await searchLivePriorArt(idea);
    if (live.ok && live.candidates.length) {
      plan.liveCandidates = {
        label: 'Candidate prior art to review (unverified — fetched live; a human must read each document)',
        query: live.query,
        sources: live.sources,
        items: live.candidates,
      };
    }
  } catch (liveErr) {
    logger.warn('Live prior-art search failed (plan unaffected)', { message: liveErr.message });
  }
  await db.updatePatentIdea({ userId: u?.id, email: u?.email, id: req.params.id, patch: { priorArtSearchPlan: plan, status: idea.status === 'raw_idea' || idea.status === 'shortlisted' ? 'prior_art_review' : idea.status } });
  res.json({ ok: true, plan, disclaimer: PATENT_OS_DISCLAIMER, db: db.dbEnabled() });
});

/* Manual prior-art records. */
app.post('/api/patents/ideas/:id/prior-art', requireAuth, validateBody(priorArtRecordSchema), async (req, res) => {
  const u = currentUser(req);
  const result = await db.addPriorArtRecord({ userId: u?.id, email: u?.email, ideaId: req.params.id, record: req.body });
  res.status(persistenceStatus(result)).json({ ok: result.ok, id: result.id || null, record: result.record || null, db: db.dbEnabled() });
});

app.get('/api/patents/ideas/:id/prior-art', requireAuth, async (req, res) => {
  const u = currentUser(req);
  const records = await db.listPriorArtRecords({ userId: u?.id, email: u?.email, ideaId: req.params.id });
  res.json({ ok: true, records, db: db.dbEnabled() });
});

app.delete('/api/patents/prior-art/:recordId', requireAuth, async (req, res) => {
  const u = currentUser(req);
  const result = await db.deletePriorArtRecord({ userId: u?.id, email: u?.email, recordId: req.params.recordId });
  res.status(persistenceStatus(result)).json({ ok: result.ok, db: db.dbEnabled() });
});

/* Invention disclosure (generate/regenerate, versioned). */
app.post('/api/patents/ideas/:id/disclosure', requireAuth, generationLimiter, async (req, res) => {
  const u = currentUser(req);
  const idea = await db.getPatentIdea({ userId: u?.id, email: u?.email, id: req.params.id });
  if (!idea) return res.status(404).json({ error: 'not_found', message: 'Idea not found.' });
  const payload = generateDisclosure(idea);
  const saved = await db.savePatentDisclosure({ userId: u?.id, email: u?.email, ideaId: req.params.id, payload });
  res.status(persistenceStatus(saved)).json({ ok: saved.ok, version: saved.version || 1, disclosure: payload, disclaimer: PATENT_OS_DISCLAIMER, db: db.dbEnabled() });
});

app.get('/api/patents/ideas/:id/disclosure', requireAuth, async (req, res) => {
  const u = currentUser(req);
  const disclosure = await db.getPatentDisclosure({ userId: u?.id, email: u?.email, ideaId: req.params.id });
  res.json({ ok: true, disclosure, disclaimer: PATENT_OS_DISCLAIMER, db: db.dbEnabled() });
});

/* Convert idea -> buildable project plan (linked back to the idea). */
app.post('/api/patents/ideas/:id/convert-to-project', requireAuth, generationLimiter, async (req, res) => {
  const u = currentUser(req);
  const idea = await db.getPatentIdea({ userId: u?.id, email: u?.email, id: req.params.id });
  if (!idea) return res.status(404).json({ error: 'not_found', message: 'Idea not found.' });
  const plan = convertToProject(idea);
  await db.updatePatentIdea({ userId: u?.id, email: u?.email, id: req.params.id, patch: { linkedProjectPlan: plan, status: idea.status === 'raw_idea' || idea.status === 'shortlisted' ? 'poc_planned' : idea.status } });
  res.json({ ok: true, plan, db: db.dbEnabled() });
});

/* Feedback (drives the self-learning memory). */
app.post('/api/patents/ideas/:id/feedback', requireAuth, validateBody(patentFeedbackSchema), async (req, res) => {
  const u = currentUser(req);
  const result = await db.recordPatentFeedback({ userId: u?.id, email: u?.email, ideaId: req.params.id, feedbackType: req.body?.feedbackType, notes: req.body?.notes });
  res.status(persistenceStatus(result)).json({ ok: result.ok, db: db.dbEnabled() });
});

/* Pipeline grouped by status. */
app.get('/api/patents/pipeline', requireAuth, async (req, res) => {
  const u = currentUser(req);
  const ideas = await db.listPatentIdeas({ userId: u?.id, email: u?.email, filters: {} });
  const STATUSES = ['raw_idea', 'shortlisted', 'refining', 'prior_art_review', 'poc_planned', 'disclosure_drafted', 'attorney_ready', 'filed', 'published', 'granted', 'abandoned'];
  const pipeline = Object.fromEntries(STATUSES.map((s) => [s, []]));
  for (const i of ideas) (pipeline[i.status] || (pipeline[i.status] = [])).push(i);
  res.json({ ok: true, pipeline, statuses: STATUSES, db: db.dbEnabled() });
});

app.get('/api/patents/activity', requireAuth, async (req, res) => {
  const u = currentUser(req);
  const activity = await db.listPatentActivity({ userId: u?.id, email: u?.email, limit: 50 });
  res.json({ ok: true, activity, db: db.dbEnabled() });
});

/* Disclosures list (for the Disclosures page). */
app.get('/api/patents/disclosures', requireAuth, async (req, res) => {
  const u = currentUser(req);
  const disclosures = await db.listPatentDisclosures({ userId: u?.id, email: u?.email });
  res.json({ ok: true, disclosures, db: db.dbEnabled() });
});
}
