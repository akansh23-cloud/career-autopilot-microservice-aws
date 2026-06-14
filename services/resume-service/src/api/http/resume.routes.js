/* ============================================================================
   /api/resume/* and /api/templates/* — handler bodies moved VERBATIM from
   legacy/monolith/server.js (~lines 1743–1955 and 5059–5093). Route paths,
   request/response shapes and status codes are unchanged.

   - Deterministic scoring is preserved exactly: the SCORE is computed by the
     vendored server/utils/resume engine (src/engines/resume/*, byte-identical
     copies); the AI only EXPLAINS the already-final score (temperature 0) and
     never recomputes it. Resume quality score is out of 100 in the monolith
     today — preserved as-is (no silent change).
   - Persistence goes through the repository facade (same resumes /
     resume_analyses / resume_versions collections).
   - PDF/DOCX text extraction is performed CLIENT-SIDE (pdfjs-dist / mammoth in
     the SPA) exactly as today; the server receives already-extracted
     `resumeText`. No server-side extraction route exists to migrate.
   - Cover-letter / recruiter-message / interview-prep are produced via the AI
     proxy (/ai/messages, ai-orchestrator-service) and the application package
     (tracker-service /api/applications/package); they are not /api/resume
     routes and are intentionally not duplicated here.

   The inline AI helpers (aiResumeFeedback, fallbackResumeFeedback,
   parseJSONLoose) are copied verbatim from the monolith.
   ============================================================================ */
import { logger } from '@career-autopilot/logger';
import { requireAuth, currentUser, persistenceStatus, aiLimiter, generationLimiter } from '@career-autopilot/auth-sdk';
import {
  validateBody, resumeAnalyzeSchema, resumeTailorSchema, resumeVersionSchema, templateImageSchema,
} from '@career-autopilot/validation';
import {
  scoreResume, normalizeResumeText, normalizeRole, hashResume as computeResumeHash,
  SCORING_VERSION, buildFeedback, parseJD, computeJobFit, tailorResume, checkFabrication,
} from '../../engines/resume/index.js';
import * as db from '../../infrastructure/repositories/resumeRepository.js';

/* Copied verbatim from legacy/monolith/server.js (~line 4122). */
function parseJSONLoose(text) {
  if (!text) return null;
  const m = text.match(/[\[{][\s\S]*[\]}]/);
  if (!m) return null;
  try { return JSON.parse(m[0]); } catch { return null; }
}

export function registerResumeRoutes(app) {
  app.post('/api/resume/save-analysis', requireAuth, async (req, res) => {
    const u = currentUser(req);
    const resume = req.body?.resume || req.body || {};
    const result = await db.saveResumeSnapshot({ userId: u?.id, email: u?.email, resume });
    res.status(persistenceStatus(result)).json({ ok: result.ok, db: db.dbEnabled(), result });
  });
  
  /* ============================================================
     DETERMINISTIC RESUME ANALYSIS
     ------------------------------------------------------------
     The SCORE is computed entirely by server/utils/resume/scoringEngine.js
     (no LLM). The AI is used ONLY to explain the already-final score and to
     write summary/strengths/improvements — it is explicitly told NOT to change
     the number. Same resumeText + targetRole + scoringVersion always yields the
     same score, and a per-user content hash caches the result so a re-upload
     returns the identical analysis.
     ============================================================ */
  async function aiResumeFeedback({ resumeText, scoredRole, deterministic }) {
    const key = process.env.ANTHROPIC_API_KEY;
    if (!key) return null;
    const sys =
      'You are an expert ATS resume reviewer. The final score has ALREADY been calculated by the system. ' +
      'Do NOT change, recompute, or contradict it. Only EXPLAIN it and give concrete, actionable suggestions. ' +
      'Return ONLY valid JSON (no prose, no markdown fences) with shape: ' +
      '{"summary":"<one sentence referencing the given score>","strengths":["..."],"improvements":["..."],"missingKeywordNotes":["short note per missing keyword on where to add it"]}.';
    const user =
      `TARGET ROLE: ${scoredRole}\n` +
      `FINAL SCORE (do not change): ${deterministic.score}/100\n` +
      `SUB-SCORES: ATS ${deterministic.ats}, Impact ${deterministic.impact}, Clarity ${deterministic.clarity}\n` +
      `BREAKDOWN: ${JSON.stringify(deterministic.breakdown)}\n` +
      `MATCHED KEYWORDS: ${JSON.stringify(deterministic.matchedKeywords.slice(0, 30))}\n` +
      `MISSING KEYWORDS: ${JSON.stringify(deterministic.missingKeywords.slice(0, 20))}\n` +
      `RESUME:\n"""${String(resumeText).slice(0, 8000)}"""`;
    try {
      const r = await fetch('https://api.anthropic.com/v1/messages', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-api-key': key, 'anthropic-version': '2023-06-01' },
        body: JSON.stringify({
          model: 'claude-sonnet-4-20250514',
          max_tokens: 1100,
          temperature: 0, // determinism for the explanation too
          system: sys,
          messages: [{ role: 'user', content: user }],
        }),
      });
      if (!r.ok) return null;
      const data = await r.json().catch(() => null);
      const text = (data?.content || []).filter((b) => b.type === 'text').map((b) => b.text).join('\n');
      const parsed = parseJSONLoose(text);
      if (!parsed) return null;
      return {
        summary: typeof parsed.summary === 'string' ? parsed.summary.slice(0, 1000) : '',
        strengths: Array.isArray(parsed.strengths) ? parsed.strengths.map(String).slice(0, 12) : [],
        improvements: Array.isArray(parsed.improvements) ? parsed.improvements.map(String).slice(0, 12) : [],
        missingKeywordNotes: Array.isArray(parsed.missingKeywordNotes) ? parsed.missingKeywordNotes.map(String).slice(0, 20) : [],
      };
    } catch { return null; }
  }
  
  /* Deterministic, no-AI fallback feedback so the endpoint NEVER fails just
     because AI is unavailable. */
  function fallbackResumeFeedback(d, scoredRole) {
    return { ...buildFeedback(d, scoredRole), missingKeywordNotes: [] };
  }
  
  app.post('/api/resume/analyze', requireAuth, aiLimiter, validateBody(resumeAnalyzeSchema), async (req, res) => {
    try {
      const u = currentUser(req);
      const { resumeText, fileName } = req.body || {};
      const targetRole = normalizeRole(req.body?.targetRole); // empty -> "General"; never silently uses AI's role
  
      if (!resumeText || String(resumeText).trim().length < 40) {
        return res.status(400).json({ error: 'resume_too_short', message: 'Please provide more resume text to analyze (at least a few lines).' });
      }
  
      const normalized = normalizeResumeText(resumeText);
      const hash = computeResumeHash(normalized, targetRole, SCORING_VERSION);
  
      // 1) Cache hit -> return the identical stored analysis (same score, always).
      const cached = await db.findResumeAnalysis({
        userId: u?.id, email: u?.email, resumeHash: hash, targetRole, scoringVersion: SCORING_VERSION,
      });
      if (cached) {
        return res.json({ ...cached, scoredRole: targetRole, cached: true, scoringVersion: SCORING_VERSION });
      }
  
      // 2) Deterministic scoring (the source of truth for the number).
      const d = scoreResume({ resumeText, targetRole });
  
      // 3) AI explanation only (temperature 0). Falls back to deterministic prose
      //    if AI is unavailable — the score is NEVER blocked by AI failure.
      let feedback = await aiResumeFeedback({ resumeText, scoredRole: targetRole, deterministic: d });
      let feedbackSource = 'ai';
      if (!feedback || (!feedback.summary && !feedback.strengths.length && !feedback.improvements.length)) {
        feedback = fallbackResumeFeedback(d, targetRole);
        feedbackSource = 'deterministic';
      }
  
      const analysis = {
        score: d.score,
        ats: d.ats,
        impact: d.impact,
        clarity: d.clarity,
        breakdown: d.breakdown,
        matchedKeywords: d.matchedKeywords,
        missingKeywords: d.missingKeywords,
        qualityChecks: d.qualityChecks || [],   // deterministic findings — never AI-generated
        skillEvidence: d.skillEvidence || [],
        summary: feedback.summary || `Scored ${d.score}/100 for ${targetRole}.`,
        strengths: feedback.strengths || [],
        improvements: feedback.improvements || [],
        missingKeywordNotes: feedback.missingKeywordNotes || [],
        recommendedRole: d.recommendedRole,   // SUGGESTION ONLY — never re-scores
        scoredRole: targetRole,
        fileName: fileName || '',
        targetRole,
        resumeHash: hash,
        scoringVersion: SCORING_VERSION,
        experienceLevel: d.experienceLevel,
        feedbackSource,
        cached: false,
      };
  
      // 4) Persist the full breakdown (best-effort; analysis is still returned
      //    even if the DB is off or the write fails).
      await db.saveResumeAnalysis({ userId: u?.id, email: u?.email, analysis });
  
      res.json({ ...analysis, db: db.dbEnabled() });
    } catch (err) {
      logger.error('Resume analyze failed', { message: err.message });
      res.status(500).json({ error: 'analyze_failed', message: 'Could not analyze the resume. Please try again.' });
    }
  });
  
  /* ============================================================
     RESUME-TO-JD FIT + SAFE TAILORING
     ------------------------------------------------------------
     Deterministic JD parse + Job Fit Score (separate from the resume-quality
     score) + fact-preserving tailoring. The tailoring engine NEVER fabricates
     experience; missing skills are returned as review suggestions, and a
     fabrication checker diffs original vs tailored facts and flags any new,
     unsupported claims.
     ============================================================ */
  app.post('/api/resume/tailor', requireAuth, aiLimiter, validateBody(resumeTailorSchema), async (req, res) => {
    try {
      const { resumeText, jobDescription, fileName } = req.body || {};
      const targetRole = normalizeRole(req.body?.targetRole);
      const mode = ['conservative', 'balanced', 'aggressive'].includes(req.body?.mode) ? req.body.mode : 'balanced';
  
      if (!resumeText || String(resumeText).trim().length < 40) {
        return res.status(400).json({ error: 'resume_too_short', message: 'Please provide more resume text to tailor.' });
      }
      if (!jobDescription || String(jobDescription).trim().length < 30) {
        return res.status(400).json({ error: 'jd_too_short', message: 'Please paste a fuller job description to tailor against.' });
      }
  
      const jd = parseJD({ jobDescription, targetRole });
      const fitBefore = computeJobFit({ resumeText, jd });
      const tailored = tailorResume({ resumeText, jd, targetRole, mode });
      const fitAfter = computeJobFit({ resumeText: tailored.tailoredResume.text, jd });
      const fabrication = checkFabrication({ originalResume: resumeText, tailoredResume: tailored.tailoredResume.text });
  
      res.json({
        jd,
        tailoredResume: tailored.tailoredResume,
        jobFitScoreBefore: fitBefore.score,
        jobFitScoreAfter: fitAfter.score,
        jobFitBreakdownBefore: fitBefore.breakdown,
        jobFitBreakdownAfter: fitAfter.breakdown,
        keywordsAdded: tailored.keywordsAdded,
        keywordsMissing: tailored.keywordsMissing,
        changeLog: tailored.changeLog,
        safeChanges: tailored.safeChanges,
        needsReview: tailored.needsReview,
        fabricationRisks: fabrication.risks,
        fabricationSafe: fabrication.safe,
        integrityScore: fabrication.integrityScore,
        mode,
        fileName: fileName || '',
        targetRole,
        scoringVersion: SCORING_VERSION,
        db: db.dbEnabled(),
      });
    } catch (err) {
      logger.error('Resume tailor failed', { message: err.message });
      res.status(500).json({ error: 'tailor_failed', message: 'Could not tailor the resume. Please try again.' });
    }
  });
  
  /* ============================================================
     RESUME VERSION MANAGER
     ------------------------------------------------------------
     Base / role-specific / job-specific resume versions, each storing its
     score, job-fit score, keywords and change log. Backend-owned; the client
     only displays what it returns.
     ============================================================ */
  app.get('/api/resume/versions', requireAuth, async (req, res) => {
    const u = currentUser(req);
    const versions = await db.listResumeVersions({ userId: u?.id, email: u?.email });
    res.json({ ok: true, versions, db: db.dbEnabled() });
  });
  
  app.post('/api/resume/versions', requireAuth, validateBody(resumeVersionSchema), async (req, res) => {
    const u = currentUser(req);
    const result = await db.saveResumeVersion({ userId: u?.id, email: u?.email, version: req.body || {} });
    res.status(persistenceStatus(result)).json({ ok: result.ok, version: result.version || null, db: db.dbEnabled(), result });
  });
  
  app.delete('/api/resume/versions/:id', requireAuth, async (req, res) => {
    const u = currentUser(req);
    const result = await db.deleteResumeVersion({ userId: u?.id, email: u?.email, id: req.params.id });
    res.status(persistenceStatus(result)).json({ ok: result.ok, db: db.dbEnabled(), result });
  });

  /* ---- /api/templates/analyze-custom-template (verbatim ~line 5059) ---- */
  app.post('/api/templates/analyze-custom-template', requireAuth, generationLimiter, validateBody(templateImageSchema), async (req, res) => {
    const key = process.env.ANTHROPIC_API_KEY;
    const { imageBase64, mime } = req.body || {};
    const data = String(imageBase64 || '').includes(',') ? String(imageBase64).split(',')[1] : imageBase64;
    if (!key) return res.json({ ok: false, error: 'ai_unavailable', message: 'Vision analysis unavailable; using fallback.' });
    if (!data) return res.status(400).json({ ok: false, error: 'no_image' });
    const prompt = `You are a resume layout analyst. Analyse this resume TEMPLATE image and return ONLY JSON, no prose:
  {"templateName":string,"layoutType":"single-column"|"two-column"|"sidebar-left"|"sidebar-right"|"banner-header","pageSize":"A4"|"Letter","margins":{"top":number,"right":number,"bottom":number,"left":number},"colorPalette":{"accent":"#RRGGBB","headerBg":"#RRGGBB","text":"#RRGGBB"},"fontStyle":"sans"|"serif","headerLayout":"left"|"center"|"banner","contactLayout":"inline"|"stacked","sectionOrder":["summary","experience","skills","education","projects","certifications"],"sectionStyles":{"titleCase":"upper"|"title","divider":"bar"|"line"|"none","accentTitles":true|false},"columnLayout":1|2,"bulletStyle":"disc"|"dash"|"square","dividerStyle":"line"|"bar"|"none","spacingRules":"tight"|"normal"|"airy","atsScoreEstimate":number,"recommendations":[string]}`;
    try {
      const r = await fetch('https://api.anthropic.com/v1/messages', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-api-key': key, 'anthropic-version': '2023-06-01' },
        body: JSON.stringify({ model: 'claude-sonnet-4-20250514', max_tokens: 900, messages: [{ role: 'user', content: [
          { type: 'image', source: { type: 'base64', media_type: mime || 'image/png', data } },
          { type: 'text', text: prompt },
        ] }] }),
      });
      if (!r.ok) return res.json({ ok: false, error: 'ai_unavailable' });
      const j = await r.json().catch(() => null);
      const text = (j?.content || []).filter((b) => b.type === 'text').map((b) => b.text).join('\n');
      const parsed = parseJSONLoose(text);
      if (!parsed) return res.json({ ok: false, error: 'parse_failed' });
      res.json({ ok: true, source: 'ai', analysis: parsed });
    } catch (e) {
      res.json({ ok: false, error: 'ai_error' });
    }
  });
  
  /* JSON 404 for unmatched backend routes (so the SPA fallback never swallows a
     mistyped API path and returns HTML to an API client). */
  app.use(['/jobs', '/auth', '/apply', '/ai', '/api', '/contacts', '/opportunities', '/support', '/dashboard', '/profile'], (req, res) => {
    res.status(404).json({ error: 'not_found', message: `No such endpoint: ${req.method} ${req.path}` });
  });
  
  /* SPA fallback: keep API/backend routes intact, send UI for normal browser paths. */
}
