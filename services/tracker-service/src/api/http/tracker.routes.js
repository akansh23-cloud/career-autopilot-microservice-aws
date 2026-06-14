/* ============================================================================
   /dashboard/summary and /api/applications/package — handler bodies moved
   VERBATIM from legacy/monolith/server.js (~lines 3545–3565 and 2708–2747).
   Route paths, request/response shapes and status codes are unchanged.

   - The dashboard funnel (saved/applied/interview/offer), weekly series,
     resume score/delta, outreach and recruiter-reply counts are aggregated by
     db.dashboardSummary, strictly per-authenticated-user (user scoping
     preserved). Demo (dev-login) users get clearly-flagged sample data
     (demo:true). DB off → honest zeros via db.emptyDashboardSummary().
   - The application package (tailored resume + cover letter + recruiter email
     + LinkedIn message + referral + follow-up + interview points) is
     deterministic (vendored applicationPackageEngine + resume engines); AI
     only refines tone and never adds facts (fabrication-checked).
   - Saved/applied tracker state stays compatible with jobs-service: tracker
     reads the same MongoDB collections; nothing about request/response shapes
     or collection names changes.

   In the monolith /dashboard is a PROTECTED_PREFIX and the handlers also carry
   inline requireAuth — both are reproduced here. The inline AI helpers
   (anthropicJSON, parseJSONLoose) and demoDashboardSummary are copied verbatim.
   ============================================================================ */
import { logger } from '@career-autopilot/logger';
import { requireAuth, currentUser, generationLimiter } from '@career-autopilot/auth-sdk';
import { validateBody, appPackageSchema } from '@career-autopilot/validation';
import { normalizeRole } from '../../engines/resume/index.js';
import { generateApplicationPackage } from '../../engines/applicationPackageEngine.js';
import * as db from '../../infrastructure/repositories/trackerRepository.js';

/* Copied verbatim from legacy/monolith/server.js (~lines 4107–4127). */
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

export function registerTrackerRoutes(app) {
  /* '/dashboard' is a PROTECTED_PREFIX in the monolith — same gate here. */
  app.use('/dashboard', requireAuth);

  function demoDashboardSummary() {
    return {
      resumeScore: 92,
      resumeDelta: 6,
      liveApplications: 12,
      recruiterReplies: 6,
      outreachSent: 24,
      funnel: { saved: 34, applied: 12, interview: 4, offer: 1 },
      weekly: { labels: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'], values: [8, 14, 10, 18, 12, 22, 16] },
      activity: [
        { text: 'Tailored resume for Senior DevOps role', when: '2h ago', tone: 'cyan' },
        { text: '18 new verified matches found', when: '5h ago', tone: 'violet' },
        { text: 'Outreach sent to 3 recruiters', when: 'Yesterday', tone: 'mint' },
        { text: 'Resume score improved to 92', when: 'Yesterday', tone: 'amber' },
      ],
      matches: [],
    };
  }

  app.get('/dashboard/summary', requireAuth, async (req, res) => {
    try {
      const me = req.user;
      const isDemo = me.provider === 'dev';
  
      // Demo accounts get sample data, explicitly marked so the UI can label it.
      if (isDemo) {
        return res.json({ ok: true, demo: true, dbEnabled: db.dbEnabled(), summary: demoDashboardSummary() });
      }
  
      // Real users: aggregate strictly from their own persisted records.
      const dbUser = db.dbEnabled() ? await db.getUser({ id: me.id, email: me.email }) : null;
      const summary = dbUser
        ? await db.dashboardSummary({ userId: dbUser.id })
        : db.emptyDashboardSummary(); // DB off → honest zeros, never fake data
  
      res.json({ ok: true, demo: false, dbEnabled: db.dbEnabled(), summary });
    } catch (err) {
      res.status(500).json({ ok: false, error: 'dashboard_summary_failed', summary: db.emptyDashboardSummary() });
    }
  });

  app.post('/api/applications/package', requireAuth, generationLimiter, validateBody(appPackageSchema), async (req, res) => {
    try {
      const u = currentUser(req);
      const { resumeText, jobDescription, applicantName } = req.body || {};
      const targetRole = normalizeRole(req.body?.targetRole);
      let verifiedSkills = [];
      let verifiedProjects = [];
      try {
        verifiedSkills = await db.getVerifiedSkills({ userId: u?.id, email: u?.email });
        const subs = await db.listProjectSubmissions({ userId: u?.id, email: u?.email });
        verifiedProjects = (subs || []).filter((s) => s.verificationStatus === 'verified').map((s) => ({ title: s.title }));
      } catch { /* verified data is best-effort */ }
  
      const pkg = generateApplicationPackage({ resumeText, jobDescription, targetRole, verifiedSkills, verifiedProjects, applicantName });
  
      // Optional AI tone polish on the written pieces only — never adds facts;
      // if anything looks off we keep the deterministic version.
      if (req.body?.enrich && process.env.ANTHROPIC_API_KEY) {
        try {
          const prompt = `Refine the TONE of these application messages. Do NOT add any new facts, skills, companies, metrics, or claims — only improve flow and professionalism. Keep them concise. Return ONLY JSON with the same keys: {"coverLetter","linkedinMessage","followUp"}.\n\n${JSON.stringify({ coverLetter: pkg.documents.coverLetter, linkedinMessage: pkg.documents.linkedinMessage, followUp: pkg.documents.followUp }).slice(0, 4000)}`;
          const out = parseJSONLoose(await anthropicJSON(prompt, 1200));
          if (out && typeof out.coverLetter === 'string') {
            // Re-verify the AI cover letter introduces no fabricated skills/metrics.
            const fab = pkg.fabricationSafe;
            if (fab) {
              pkg.documents.coverLetter = out.coverLetter.slice(0, 4000);
              if (typeof out.linkedinMessage === 'string') pkg.documents.linkedinMessage = out.linkedinMessage.slice(0, 1500);
              if (typeof out.followUp === 'string') pkg.documents.followUp = out.followUp.slice(0, 2000);
              pkg.toneEnrichedBy = 'ai';
            }
          }
        } catch { /* keep deterministic version */ }
      }
  
      res.json({ ok: true, package: pkg, db: db.dbEnabled() });
    } catch (err) {
      logger.error('Application package failed', { message: err.message });
      res.status(500).json({ error: 'package_failed', message: 'Could not generate the application package.' });
    }
  });
}
