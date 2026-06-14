/* ============================================================================
   project-service — Project OS / Project Studio core HTTP routes.

   Handler bodies + their deterministic helpers were lifted VERBATIM from
   legacy/monolith/server.js. Route paths, request/response shapes and status
   codes are unchanged. Cross-cutting deps (requireAuth, currentUser,
   generationLimiter, validateBody + schemas) come from the shared SDK/validation
   packages; deterministic engines (skill verification, architecture, arch-spec)
   come from @career-autopilot/legacy-engines (the monolith's server/utils copied
   byte-identical); persistence goes through projectRepository.js.

   Route groups owned here:
     POST   /api/projects/submit
     GET    /api/projects/submissions
     GET    /api/skills/xp            (project skill-XP — see README ownership note)
     GET    /api/skills/verified
     POST   /api/architecture/generate
     POST   /api/projects/generate-roadmap | generate-readme | generate-resume-bullets
            | generate-linkedin-post | generate-interview-prep
     POST   /api/creator/discover | validate | blueprint | ip
     GET    /api/creator/trends
     POST   /api/projects/analyze-github
     POST   /api/projects/verify-live-link

   The additional project route groups (/api/project-intelligence, /api/project-builder,
   /api/architecture/*, /api/workspace, /api/projects/store) are mounted in app.js
   directly from their monolith route modules (via legacy-engines) with injected deps.
   ============================================================================ */
import { requireAuth, currentUser, generationLimiter } from '@career-autopilot/auth-sdk';
import { validateBody, projectSubmissionSchema, architectureSchema } from '@career-autopilot/validation';
import { logger } from '@career-autopilot/logger';
import {
  verifyProjectSubmission, levelForXp,
  generateArchitecture, ARCH_LEVELS, generateArchitectureSpec,
} from '@career-autopilot/legacy-engines';
import * as db from '../../infrastructure/repositories/projectRepository.js';

export function registerProjectCoreRoutes(app) {
  /* ---- deterministic helpers (verbatim from monolith) ---- */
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
function psTechStack(type) {
  const map = {
    Frontend: ['React', 'Vite', 'TypeScript', 'Tailwind CSS', 'Vitest'],
    Backend: ['Node.js', 'Express', 'PostgreSQL', 'Prisma', 'JWT', 'Jest'],
    'Full Stack': ['React', 'TypeScript', 'Node.js', 'Express', 'PostgreSQL', 'Docker'],
    DevOps: ['Docker', 'Kubernetes', 'Terraform', 'GitHub Actions', 'Helm', 'Prometheus'],
    Data: ['Python', 'Airflow', 'Spark', 'dbt', 'PostgreSQL'],
    'AI/ML': ['Python', 'PyTorch', 'FastAPI', 'MLflow', 'Docker'],
    Cloud: ['AWS Lambda', 'API Gateway', 'DynamoDB', 'Terraform', 'CloudWatch'],
    Cybersecurity: ['Python', 'OWASP ZAP', 'Docker', 'Nmap', 'GitHub Actions'],
  };
  return map[type] || map['Full Stack'];
}
function psFallbackProject(input = {}) {
  const role = input.targetRole || 'Software Engineer';
  const type = input.type || 'Full Stack';
  const skills = Array.from(new Set([...(input.sourceMissingSkills || []), ...psTechStack(type)])).slice(0, 12);
  const title = `Production-grade ${type} project for ${role}`;
  return {
    title, targetRole: role, type, difficulty: input.difficulty || 'Intermediate', duration: input.duration || '1 week',
    skillsCovered: skills, sourceMissingSkills: input.sourceMissingSkills || [],
    problemStatement: `Demonstrate ${skills.slice(0, 3).join(', ')} with a deployable, recruiter-visible project.`,
    useCase: `A practical ${type} project producing real proof-of-work: a deployment, README and measurable results.`,
    techStack: psTechStack(type),
    architecture: `Cleanly separated ${type} architecture with tests, CI/CD and a public deployment.`,
    steps: [
      { phase: 'Setup & design', tasks: ['Define scope', 'Set up repo + CI', 'Design architecture'] },
      { phase: 'Core build', tasks: [`Implement core ${type} features`, `Apply ${skills.slice(0, 3).join(', ')}`] },
      { phase: 'Ship & prove', tasks: ['Deploy publicly', 'Write README + screenshots', 'Capture metrics'] },
    ],
  };
}
function psBullets(p = {}) {
  const s = (p.skillsCovered || []).slice(0, 4);
  return [
    `Built ${p.title || 'a portfolio project'} using ${s.slice(0, 3).join(', ') || 'a modern stack'}.`,
    `Implemented ${s[0] || 'core features'} with tests and CI/CD, deployed to a public URL.`,
    `Documented architecture and results in a README to provide recruiter-visible proof-of-work.`,
  ];
}
function psInterview(p = {}) {
  const out = [
    { q: 'Walk me through the architecture of this project.', a: 'Describe components, data flow and one key trade-off.' },
    { q: 'Why this tech stack?', a: 'Tie each choice to a requirement and name one rejected alternative.' },
    { q: 'Hardest problem and how you solved it?', a: 'Symptom -> diagnosis -> fix -> verification.' },
  ];
  (p.skillsCovered || []).slice(0, 3).forEach((s) => out.push({ q: `How did you use ${s}?`, a: `Explain ${s}'s concrete role and how you'd scale it.` }));
  return out;
}
function parseRepoRef(raw = '') {
  let s = String(raw || '').trim();
  if (!s) return null;
  s = s.replace(/^git\+/, '').replace(/\.git$/, '').replace(/\/+$/, '');
  s = s.replace(/^https?:\/\//i, '').replace(/^www\./i, '');
  s = s.replace(/^github\.com\//i, '');
  const parts = s.split('/').filter(Boolean);
  if (parts.length < 2) return null;
  const owner = parts[0];
  const repo = parts[1];
  if (!/^[\w.-]+$/.test(owner) || !/^[\w.-]+$/.test(repo)) return null;
  return { owner, repo };
}
async function ghFetch(path, { json = true } = {}) {
  const headers = { 'User-Agent': 'career-autopilot', Accept: 'application/vnd.github+json' };
  if (process.env.GITHUB_TOKEN) headers.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`;
  const r = await fetch(`https://api.github.com${path}`, { headers });
  if (r.status === 403 || r.status === 429) { const e = new Error('rate_limited'); e.code = 'rate_limited'; throw e; }
  if (r.status === 404) { const e = new Error('not_found'); e.code = 'not_found'; throw e; }
  if (!r.ok) { const e = new Error('github_error'); e.code = 'github_error'; throw e; }
  return json ? r.json() : r.text();
}
function detectFilesFromRoot(entries = []) {
  const names = entries.map((e) => ({ name: e.name, type: e.type }));
  const lower = names.map((n) => n.name.toLowerCase());
  const hasFile = (n) => lower.includes(n.toLowerCase());
  const hasDir = (n) => names.some((x) => x.type === 'dir' && x.name.toLowerCase() === n.toLowerCase());
  return {
    'package.json': hasFile('package.json'),
    'requirements.txt': hasFile('requirements.txt'),
    'pom.xml': hasFile('pom.xml'),
    'build.gradle': hasFile('build.gradle') || hasFile('build.gradle.kts'),
    Dockerfile: hasFile('Dockerfile'),
    'docker-compose.yml': hasFile('docker-compose.yml') || hasFile('docker-compose.yaml') || hasFile('compose.yaml'),
    kubernetes: hasDir('k8s') || hasDir('kubernetes') || hasDir('manifests') || names.some((n) => /\.ya?ml$/i.test(n.name) && /(deploy|service|ingress|k8s)/i.test(n.name)),
    terraform: hasDir('infra') || hasDir('terraform') || names.some((n) => /\.tf$/i.test(n.name)),
    githubWorkflows: hasDir('.github'),
    tests: hasDir('tests') || hasDir('test') || hasDir('__tests__') || hasDir('spec'),
    src: hasDir('src') || hasDir('app') || hasDir('lib'),
    docs: hasDir('docs') || hasDir('documentation'),
    deployment: hasFile('vercel.json') || hasFile('netlify.toml') || hasFile('Procfile') || hasFile('render.yaml') || hasFile('railway.json') || hasFile('fly.toml') || hasFile('serverless.yml') || hasFile('serverless.yaml'),
    envExample: hasFile('.env.example') || hasFile('.env.sample') || hasFile('.env.template'),
    screenshots: hasDir('screenshots') || hasDir('assets') || hasDir('docs') || hasDir('.github'),
    readme: names.some((n) => /^readme(\.md|\.rst|\.txt)?$/i.test(n.name)),
    license: names.some((n) => /^licen[sc]e/i.test(n.name)),
  };
}

  /* ---- route handlers (verbatim from monolith) ---- */
app.post('/api/projects/submit', requireAuth, generationLimiter, validateBody(projectSubmissionSchema), async (req, res) => {
  try {
    const u = currentUser(req);
    const submission = req.body || {};
    const result = verifyProjectSubmission(submission); // deterministic, no AI

    // Persist submission + apply XP to the per-skill ledger (duplicate-safe).
    let id = null;
    if (db.dbEnabled()) {
      const saved = await db.saveProjectSubmission({ userId: u?.id, email: u?.email, submission, result });
      id = saved.id || null;
      if (saved.ok) {
        await db.applySkillVerification({ userId: u?.id, email: u?.email, projectId: id, result, levelForXp });
      }
    }
    res.json({ ok: true, id, ...result, db: db.dbEnabled() });
  } catch (err) {
    logger.error('Project submit failed', { message: err.message });
    res.status(500).json({ error: 'submit_failed', message: 'Could not submit the project. Please try again.' });
  }
});

/* List my submissions. */
app.get('/api/projects/submissions', requireAuth, async (req, res) => {
  const u = currentUser(req);
  const submissions = await db.listProjectSubmissions({ userId: u?.id, email: u?.email });
  res.json({ ok: true, submissions, db: db.dbEnabled() });
});

/* My skill-XP summary (expandable UI source). verifiedOnly=1 -> only counted skills. */
app.get('/api/skills/xp', requireAuth, async (req, res) => {
  const u = currentUser(req);
  const verifiedOnly = String(req.query.verifiedOnly || '') === '1';
  const summary = await db.getSkillXpSummary({ userId: u?.id, email: u?.email, verifiedOnly });
  res.json({ ok: true, ...summary, db: db.dbEnabled() });
});

/* Canonical verified-skills list other features may count. */
app.get('/api/skills/verified', requireAuth, async (req, res) => {
  const u = currentUser(req);
  const verifiedSkills = await db.getVerifiedSkills({ userId: u?.id, email: u?.email });
  res.json({ ok: true, verifiedSkills, db: db.dbEnabled() });
});
app.post('/api/architecture/generate', requireAuth, generationLimiter, validateBody(architectureSchema), async (req, res) => {
  try {
    const body = req.body || {};
    const level = ARCH_LEVELS.includes(body.level) ? body.level : 'production';
    const project = {
      title: body.title || 'Application',
      description: body.description || '',
      techStack: Array.isArray(body.techStack) ? body.techStack : [],
      targetRole: body.targetRole || '',
      difficulty: body.difficulty || '',
      teamSize: body.teamSize || 0,
    };
    const arch = generateArchitecture(project, { level }); // deterministic source of truth

    /* Architecture Diagram OS (additive, backward compatible): attach the new
       structured spec + per-view Mermaid + validation alongside the legacy
       fields. If the new engine ever fails, the legacy response is unaffected. */
    let archSpecPkg = null;
    try {
      archSpecPkg = generateArchitectureSpec(
        { ...project, projectId: body.projectId || '', cloudProvider: body.cloudProvider || '' },
        { targetLevel: level === 'college_saas' ? 'college_saas' : level, cloudProvider: body.cloudProvider || '' }
      );
    } catch (specErr) {
      logger.warn('Architecture spec generation failed (legacy response unaffected)', { message: specErr.message });
    }

    // Optional AI narrative enrichment — never changes score/diagrams/gaps.
    let narrative = '';
    if (body.enrich && process.env.ANTHROPIC_API_KEY) {
      const prompt = `You are a principal engineer. The architecture, maturity score (${arch.maturityScore.total}/100) and gaps are ALREADY decided by the system — do NOT change, recompute or contradict them. Write a concise 2-3 paragraph narrative explaining WHY this architecture fits the project and how to address the listed gaps. Return plain text only.\n\nPROJECT: ${JSON.stringify(project).slice(0, 1500)}\nSTYLE: ${arch.recommendedStyle.style}\nGAPS: ${JSON.stringify(arch.gaps)}`;
      const text = await anthropicJSON(prompt, 900);
      if (text && typeof text === 'string') narrative = text.slice(0, 2500);
    }

    res.json({
      ok: true, architecture: arch, narrative, db: db.dbEnabled(),
      // ---- Architecture Diagram OS additions (null-safe for old clients) ----
      architectureSpec: archSpecPkg?.architectureSpec || null,
      mermaidViews: archSpecPkg?.mermaidViews || null,
      validation: archSpecPkg?.validation || null,
      specWarnings: archSpecPkg?.warnings || [],
      specRecommendations: archSpecPkg?.recommendations || [],
    });
  } catch (err) {
    logger.error('Architecture generate failed', { message: err.message });
    res.status(500).json({ error: 'architecture_failed', message: 'Could not generate the architecture.' });
  }
});
app.post('/api/projects/generate-roadmap', requireAuth, generationLimiter, async (req, res) => {
  const input = req.body || {};

  /* Architecture Diagram OS: every generated project carries a structured
     architectureSpec + validation + legacy-compatible Mermaid. Deterministic
     and failure-safe — if the engine throws, the project is returned without
     a spec and the client's legacy Mermaid generator covers the diagram. */
  const attachArchitecture = (project) => {
    try {
      const pkg = generateArchitectureSpec(
        {
          projectId: project.id || '',
          title: project.title || input.title || 'Project',
          description: `${project.problemStatement || ''} ${project.useCase || ''} ${project.architecture || ''}`.trim(),
          techStack: Array.isArray(project.techStack) ? project.techStack : [],
          targetRole: project.targetRole || input.targetRole || '',
          projectType: project.type || input.type || '',
        },
        { targetLevel: 'production' }
      );
      project.architectureSpec = pkg.architectureSpec;
      project.architectureValidation = pkg.validation;
      if (!project.architectureDiagram) project.architectureDiagram = pkg.mermaidViews.component;
    } catch (err) {
      logger.warn('Roadmap architecture spec failed (project unaffected)', { message: err.message });
    }
    return project;
  };

  const prompt = `You are a senior engineer designing a portfolio project. Return ONLY JSON (no prose) with keys: title, targetRole, type, difficulty, duration, skillsCovered (array), problemStatement, useCase, techStack (array), architecture, steps (array of {phase, tasks[]}). Base it on role="${input.targetRole}", level="${input.difficulty}", duration="${input.duration}", type="${input.type}", missingSkills=${JSON.stringify(input.sourceMissingSkills || [])}, and this JD (optional): """${(input.jd || '').slice(0, 1500)}""". The project must specifically cover the missing skills.`;
  const ai = parseJSONLoose(await anthropicJSON(prompt, 1800));
  if (ai && ai.title) return res.json({ ok: true, project: attachArchitecture(ai), generatedBy: 'ai' });
  res.json({ ok: true, project: attachArchitecture(psFallbackProject(input)), generatedBy: 'template' });
});
app.post('/api/projects/generate-readme', requireAuth, generationLimiter, async (req, res) => {
  const p = (req.body && req.body.project) || {};
  const prompt = `Write a professional GitHub README.md (markdown only, no commentary) for this project: ${JSON.stringify(p).slice(0, 4000)}. Include title, overview, skills, tech stack, architecture, getting started, structure, deployment, testing, demo links.`;
  const ai = await anthropicJSON(prompt, 1600);
  if (ai && ai.length > 80) return res.json({ ok: true, readme: ai, generatedBy: 'ai' });
  const skills = (p.skillsCovered || []).map((s) => `- ${s}`).join('\n');
  res.json({ ok: true, generatedBy: 'template', readme: `# ${p.title || 'Project'}\n\n> ${p.problemStatement || ''}\n\n## Overview\n${p.useCase || ''}\n\n## Skills\n${skills}\n\n## Tech stack\n${(p.techStack || []).map((s) => `- ${s}`).join('\n')}\n\n## Architecture\n${p.architecture || ''}\n\n## License\nMIT` });
});
app.post('/api/projects/generate-resume-bullets', requireAuth, generationLimiter, async (req, res) => {
  const p = (req.body && req.body.project) || {};
  const prompt = `Return ONLY a JSON array of 4 concise, quantified-where-possible resume bullet strings for this project: ${JSON.stringify(p).slice(0, 3000)}.`;
  const ai = parseJSONLoose(await anthropicJSON(prompt, 700));
  if (Array.isArray(ai) && ai.length) return res.json({ ok: true, bullets: ai.map(String), generatedBy: 'ai' });
  res.json({ ok: true, bullets: psBullets(p), generatedBy: 'template' });
});
app.post('/api/projects/generate-linkedin-post', requireAuth, generationLimiter, async (req, res) => {
  const p = (req.body && req.body.project) || {};
  const prompt = `Write a short, engaging first-person LinkedIn post (plain text, with a few emojis and 3 hashtags) announcing this portfolio project: ${JSON.stringify(p).slice(0, 3000)}.`;
  const ai = await anthropicJSON(prompt, 600);
  if (ai && ai.length > 40) return res.json({ ok: true, post: ai, generatedBy: 'ai' });
  res.json({ ok: true, generatedBy: 'template', post: `Just shipped: ${p.title || 'a new project'}\n\n${p.useCase || ''}\n\nStack: ${(p.techStack || []).slice(0, 6).join(', ')}\n\n#portfolio #buildinpublic #${(p.targetRole || 'tech').replace(/[^a-zA-Z]/g, '')}` });
});
app.post('/api/projects/generate-interview-prep', requireAuth, generationLimiter, async (req, res) => {
  const p = (req.body && req.body.project) || {};
  const prompt = `Return ONLY a JSON array of 6 objects {"q":"question","a":"model answer"} for an interview about this project: ${JSON.stringify(p).slice(0, 3000)}.`;
  const ai = parseJSONLoose(await anthropicJSON(prompt, 1400));
  if (Array.isArray(ai) && ai.length) return res.json({ ok: true, questions: ai, generatedBy: 'ai' });
  res.json({ ok: true, questions: psInterview(p), generatedBy: 'template' });
});
const CREATOR_TYPES = ['Career Project', 'Portfolio Project', 'Startup Experiment', 'SaaS MVP', 'Hackathon Project', 'Open Source Tool'];
const CREATOR_CATEGORIES = ['Best Career Fit', 'Best Quick Win', 'Best Portfolio Impact', 'Best Startup Potential', 'Best Beginner-Friendly'];

function clampScore(n, lo = 0, hi = 100) { n = Math.round(Number(n) || 0); return Math.max(lo, Math.min(hi, n)); }
function confidenceFor(score) { return score >= 80 ? 'High' : score >= 60 ? 'Medium' : 'Low'; }

// Deterministic discovery — always returns 5 ranked, well-formed recommendations.
function creatorDiscoverFallback(ctx = {}) {
  const role = ctx.targetRole || 'Software Engineer';
  const level = ctx.difficulty || 'Intermediate';
  const missing = (ctx.missingSkills || []).filter(Boolean);
  const current = (ctx.currentSkills || []).filter(Boolean);
  const seedSkill = missing[0] || current[0] || 'APIs';
  const dur = ctx.duration || '2 weeks';
  const weekly = ctx.weeklyTime || '6–10 hrs';
  const base = [
    { type: 'Career Project', category: 'Best Career Fit', difficulty: level, startup: 35, quick: false,
      title: `${role} proof-of-work platform using ${seedSkill}`,
      summary: `A deployable ${role}-aligned application that demonstrates ${[seedSkill, missing[1]].filter(Boolean).join(' + ') || 'core production skills'} end-to-end.`,
      targetUsers: 'Hiring managers and recruiters reviewing your portfolio',
      skills: Array.from(new Set([seedSkill, ...missing.slice(0, 3), 'REST APIs', 'Testing', 'CI/CD'])).slice(0, 8) },
    { type: 'Portfolio Project', category: 'Best Quick Win', difficulty: 'Beginner', startup: 20, quick: true,
      title: `Weekend ${seedSkill} mini-app with live demo`,
      summary: `A small but polished, fully deployed app you can finish quickly to fill the most visible resume gap.`,
      targetUsers: 'Recruiters scanning for a working live demo',
      skills: Array.from(new Set([seedSkill, ...current.slice(0, 2), 'Deployment', 'README'])).slice(0, 6) },
    { type: 'SaaS MVP', category: 'Best Portfolio Impact', difficulty: 'Advanced', startup: 70, quick: false,
      title: `Multi-tenant SaaS dashboard for ${role.split(' ')[0] || 'teams'} workflows`,
      summary: `A production-grade SaaS MVP with auth, billing-ready architecture, analytics and a deployed multi-user demo.`,
      targetUsers: 'Small teams who need a focused workflow tool',
      skills: Array.from(new Set([...missing.slice(0, 2), 'Auth', 'Postgres', 'Stripe/Razorpay', 'Multi-tenant', 'Analytics'])).slice(0, 8) },
    { type: 'Startup Experiment', category: 'Best Startup Potential', difficulty: level, startup: 82, quick: false,
      title: `AI workflow tool that automates a real ${role.split(' ')[0] || 'industry'} pain point`,
      summary: `Solve one painful, specific workflow with an AI-assisted product validated against real users — strong startup and proof potential.`,
      targetUsers: 'Professionals losing time on a manual, repetitive task',
      skills: Array.from(new Set(['LLM integration', ...missing.slice(0, 2), 'APIs', 'Deployment', 'Analytics'])).slice(0, 8) },
    { type: 'Open Source Tool', category: 'Best Beginner-Friendly', difficulty: 'Beginner', startup: 30, quick: true,
      title: `Open-source CLI/library for ${seedSkill}`,
      summary: `A small, well-documented open-source tool that is approachable to build and shows clean code, tests and docs.`,
      targetUsers: 'Developers who need a focused utility',
      skills: Array.from(new Set([seedSkill, ...current.slice(0, 2), 'Testing', 'Docs', 'Packaging'])).slice(0, 6) },
  ];
  return base.map((b) => {
    const stillMissing = missing.filter((s) => !b.skills.map((x) => x.toLowerCase()).includes(String(s).toLowerCase()));
    const missingCovered = missing.filter((s) => b.skills.map((x) => x.toLowerCase()).includes(String(s).toLowerCase()));
    return {
      title: b.title, summary: b.summary, type: b.type, category: b.category,
      targetUsers: b.targetUsers, targetRoleFit: role,
      skillsCovered: b.skills, missingSkillsCovered: missingCovered, stillMissingSkills: stillMissing.slice(0, 5),
      difficulty: b.difficulty, estimatedDuration: dur, weeklyTime: weekly,
      startupPotential: b.startup, proofPotential: b.quick ? 70 : 88,
      whyRecommended: missingCovered.length
        ? `Directly closes ${missingCovered.slice(0, 3).join(', ')} which your target role needs and your current profile lacks.`
        : `Aligned with ${role} and produces strong, recruiter-visible proof of work.`,
      sourceSignals: ['target role', missing.length ? 'resume skill gaps' : 'current skills', 'preferred difficulty'].filter(Boolean),
      expectedProofOutputs: ['Public GitHub repo', 'Live deployed demo', 'README + architecture diagram', b.type.includes('Startup') || b.type.includes('SaaS') ? 'First-users validation notes' : 'Test suite'],
      resumeImpactPreview: `Adds a quantified bullet: "Built and deployed ${b.title} using ${b.skills.slice(0, 3).join(', ')}."`,
      recruiterImpactPreview: `Signals hands-on ${b.skills.slice(0, 2).join(' & ')} with a verifiable live demo — stronger than a self-reported skill list.`,
    };
  });
}

app.post('/api/creator/discover', requireAuth, generationLimiter, async (req, res) => {
  const ctx = req.body || {};
  const prompt = `You are a senior career + startup mentor. Recommend EXACTLY 5 distinct project/product ideas for this person. Return ONLY a JSON array (no prose). Each object MUST have keys: title, summary (one line), type (one of ${JSON.stringify(CREATOR_TYPES)}), category (one of ${JSON.stringify(CREATOR_CATEGORIES)} — use each category once), targetUsers, targetRoleFit, skillsCovered (array), missingSkillsCovered (array), stillMissingSkills (array), difficulty (Beginner|Intermediate|Advanced), estimatedDuration, weeklyTime, startupPotential (0-100 int), proofPotential (0-100 int), whyRecommended, sourceSignals (array), expectedProofOutputs (array), resumeImpactPreview, recruiterImpactPreview. Context: role="${ctx.targetRole || ''}", level="${ctx.difficulty || ''}", year/sem="${ctx.yearSem || ''}", branch="${ctx.branch || ''}", currentSkills=${JSON.stringify((ctx.currentSkills || []).slice(0, 20))}, missingSkills=${JSON.stringify((ctx.missingSkills || []).slice(0, 20))}, weeklyTime="${ctx.weeklyTime || ''}", preferredType="${ctx.preferredType || ''}", preferredDuration="${ctx.duration || ''}", startFrom="${ctx.startFrom || ''}", customIdea="""${(ctx.customIdea || '').slice(0, 600)}""", savedJob="""${(ctx.savedJob || '').slice(0, 600)}""". Make ideas specific and non-generic (avoid plain CRUD); prefer AI workflows, real users, deployment, analytics or domain depth.`;
  const ai = parseJSONLoose(await anthropicJSON(prompt, 2600));
  let recs = Array.isArray(ai) ? ai.filter((r) => r && r.title) : null;
  if (!recs || !recs.length) recs = creatorDiscoverFallback(ctx);
  // normalise score fields
  recs = recs.slice(0, 5).map((r) => ({
    ...r,
    startupPotential: clampScore(r.startupPotential),
    proofPotential: clampScore(r.proofPotential ?? 70),
  }));
  res.json({ ok: true, recommendations: recs, generatedBy: ai ? 'ai' : 'template' });
});

function creatorValidateFallback(idea = {}) {
  const title = idea.title || 'this project';
  const generic = /todo|crud|blog|notes app|to-do|simple/i.test(`${title} ${idea.summary || ''}`);
  return {
    problemSeverity: generic ? 'Low–medium: the core problem is common and already well served.' : 'Medium–high: a specific, repeated pain point with weak existing solutions.',
    targetUsers: idea.targetUsers || 'Early adopters who feel the problem weekly.',
    userPainPoints: ['Wastes time on a manual/repetitive task', 'Existing tools are too generic or too expensive', 'No single place to do the whole workflow'],
    existingAlternatives: ['Spreadsheets / manual process', 'A generic horizontal SaaS', 'An enterprise tool that is overkill'],
    whyAlternativesWeak: ['Not tailored to this exact workflow', 'Poor UX for the specific user', 'Too costly or heavy for the target user'],
    marketJobRelevance: `Demonstrates skills employers hiring for ${idea.targetRoleFit || 'this role'} actively screen for.`,
    mvpFeasibility: 'Feasible as a focused MVP within the estimated duration if scope stays on one core workflow.',
    buildDifficulty: idea.difficulty || 'Intermediate',
    monetization: ['Subscription for power users', 'Usage-based pricing', 'Free portfolio tier + paid teams tier'],
    careerValue: 'High — produces a deployable, defensible proof-of-work artifact.',
    startupPotential: clampScore(idea.startupPotential ?? 50),
    risks: ['Scope creep beyond the core workflow', 'Low differentiation if AI/real-user depth is skipped', 'Distribution: reaching the first users'],
    assumptions: ['Users will switch from their current manual process', 'The core workflow is painful enough to pay for', 'You can reach 10 target users to test'],
    validationQuestions: ['What do you do today to solve this?', 'How much time/money does it cost you weekly?', 'What would make you switch tools?', 'Would you pay for this? How much?'],
    firstTenUsersStrategy: ['Personally onboard 10 people who have the problem', 'Post in 2–3 niche communities', 'Offer free setup in exchange for feedback'],
    successMetrics: ['10 activated users', 'Core task completed by 50%+ of signups', 'A deployed demo with real usage', '1 testimonial / case study'],
    genericWarning: generic ? 'This looks like a common CRUD app. Add an AI workflow, real users, deployment, analytics, or a domain-specific problem to make it stronger.' : '',
    score: {
      problemClarity: generic ? 12 : 16, userNeed: generic ? 10 : 16, feasibility: 15,
      differentiation: generic ? 8 : 15, careerValue: 16, startupPotential: clampScore((idea.startupPotential ?? 50) / 100 * 12, 0, 12), proofPotential: clampScore((idea.proofPotential ?? 70) / 100 * 13, 0, 13),
    },
  };
}

app.post('/api/creator/validate', requireAuth, generationLimiter, async (req, res) => {
  const idea = (req.body && req.body.idea) || {};
  const prompt = `You are a startup + career validation mentor. Validate this project/product idea and return ONLY JSON (no prose) with keys: problemSeverity, targetUsers, userPainPoints (array), existingAlternatives (array), whyAlternativesWeak (array), marketJobRelevance, mvpFeasibility, buildDifficulty, monetization (array), careerValue, startupPotential (0-100 int), risks (array), assumptions (array), validationQuestions (array), firstTenUsersStrategy (array), successMetrics (array), genericWarning (string, empty if not generic), score (object with int fields: problemClarity 0-20, userNeed 0-20, feasibility 0-15, differentiation 0-15, careerValue 0-10, startupPotential 0-12, proofPotential 0-13). Idea: ${JSON.stringify(idea).slice(0, 2500)}. If it is a generic CRUD/todo/blog app, set genericWarning advising to add AI workflow, real users, deployment, analytics or domain depth.`;
  const ai = parseJSONLoose(await anthropicJSON(prompt, 2000));
  const report = (ai && ai.score) ? ai : creatorValidateFallback(idea);
  res.json({ ok: true, report, generatedBy: (ai && ai.score) ? 'ai' : 'template' });
});

function creatorBlueprintFallback(p = {}) {
  const skills = (p.skillsCovered || p.skills || []).slice(0, 8);
  return {
    productVision: `${p.title || 'The product'} helps ${p.targetUsers || 'its users'} solve a real workflow problem with a focused, deployable tool.`,
    positioning: `For ${p.targetUsers || 'target users'} who struggle with the core problem, unlike generic alternatives, this is purpose-built and fast to adopt.`,
    problemStatement: p.problemStatement || p.summary || 'A specific, repeated workflow problem that current tools handle poorly.',
    personas: ['Primary user who performs the core task', 'Admin who manages the workspace', 'Viewer/stakeholder who consumes results'],
    userJourneys: ['Sign up → set up workspace → complete core task → see result', 'Return → review history → take next action'],
    mvpScope: ['Auth + workspace', 'The single core workflow end-to-end', 'Persistence + basic dashboard', 'Deployed public demo'],
    advancedFeatures: ['Role-based access', 'Analytics + insights', 'Integrations / API', 'Billing-ready multi-tenant'],
    featurePrioritization: [{ feature: 'Core workflow', priority: 'P0' }, { feature: 'Auth', priority: 'P0' }, { feature: 'Dashboard', priority: 'P1' }, { feature: 'Analytics', priority: 'P2' }],
    nonFunctional: ['Performance (p95 budget)', 'Security (auth, validation, secrets)', 'Reliability + error handling', 'Observability', 'Accessibility'],
    securityRequirements: ['Hash passwords (bcrypt)', 'Validate all input', 'Authz on every protected route', 'Secrets in env vars, never in repo', 'Rate limiting on auth'],
    techStack: p.techStack || ['React', 'TypeScript', 'Node.js', 'Express', 'PostgreSQL', 'Docker'],
    systemArchitecture: p.architecture || 'Client → API → services → database, with auth middleware, CI/CD and a public deployment.',
    databaseSchema: p.databaseSchema || ['users(id, email, password_hash, role, created_at)', 'workspaces(id, owner_id FK, name)', 'items(id, workspace_id FK, payload jsonb, created_at)'],
    apiDesign: ['POST /api/auth/register', 'POST /api/auth/login', 'GET /api/items', 'POST /api/items'],
    uiScreens: ['Landing', 'Auth', 'Dashboard', 'Core workflow', 'Settings'],
    folderStructure: p.repoStructure || 'client/\n  src/\nserver/\n  routes/\n  services/\n.github/workflows/ci.yml\ndocker-compose.yml\nREADME.md',
    integrations: ['Auth provider (optional)', 'One external API', 'Payments (Stripe/Razorpay) if monetised'],
    deploymentArchitecture: ['Containerise client + API', 'Managed Postgres', 'CI/CD on main', 'Frontend on Vercel, API on Render/Railway'],
    testingStrategy: ['Unit tests for services', 'API integration tests', 'One E2E user journey'],
    analytics: ['Activation (completed core task)', 'Retention (returning users)', 'Error rate', 'Latency p95'],
    launchChecklist: ['Live demo works in incognito', 'README with setup + screenshots', 'Architecture diagram', 'Resume bullets + recruiter summary', 'Announcement post drafted'],
  };
}

app.post('/api/creator/blueprint', requireAuth, generationLimiter, async (req, res) => {
  const p = (req.body && req.body.project) || {};
  const prompt = `You are a senior product engineer. Produce a product blueprint as ONLY JSON (no prose) with keys: productVision, positioning, problemStatement, personas (array), userJourneys (array), mvpScope (array), advancedFeatures (array), featurePrioritization (array of {feature, priority}), nonFunctional (array), securityRequirements (array), techStack (array), systemArchitecture (string), databaseSchema (array of strings), apiDesign (array of strings), uiScreens (array), folderStructure (string), integrations (array), deploymentArchitecture (array), testingStrategy (array), analytics (array), launchChecklist (array). Project: ${JSON.stringify({ title: p.title, summary: p.summary, type: p.type, targetUsers: p.targetUsers, skills: p.skillsCovered || p.skills, targetRole: p.targetRole || p.targetRoleFit }).slice(0, 2500)}.`;
  const ai = parseJSONLoose(await anthropicJSON(prompt, 2600));
  const blueprint = (ai && ai.productVision) ? ai : creatorBlueprintFallback(p);
  res.json({ ok: true, blueprint, generatedBy: (ai && ai.productVision) ? 'ai' : 'template' });
});

function creatorIpFallback(p = {}) {
  const title = p.title || 'the invention';
  const skills = (p.skillsCovered || p.skills || []).slice(0, 6);
  const novel = /ai|ml|llm|algorithm|optimi|real-time|distributed|pipeline|model/i.test(`${title} ${(skills).join(' ')} ${p.summary || ''}`);
  const score = {
    novelTechnicalProblem: novel ? 15 : 9,
    uniqueTechnicalSolution: novel ? 18 : 12,
    priorArtDifference: novel ? 14 : 9,
    implementationDepth: 11,
    industrialUsefulness: 8,
    documentationReadiness: 6,
  };
  const total = Object.values(score).reduce((a, b) => a + b, 0);
  let classification = 'Portfolio Project';
  if (total >= 75) classification = 'Patent Review Recommended';
  else if (total >= 60) classification = 'Research/Innovation Candidate';
  else if (total >= 45) classification = 'Startup MVP';
  return {
    inventionSummary: `${title}: a system that addresses a specific technical problem using ${skills.slice(0, 3).join(', ') || 'a novel approach'}.`,
    technicalProblem: 'Existing approaches are manual, slow, or generic for this specific workflow.',
    technicalSolution: `A method/system combining ${skills.slice(0, 3).join(', ') || 'the core components'} to automate and improve the workflow.`,
    noveltyPoints: ['Specific combination of components for this workflow', 'Automation of a previously manual step', 'Domain-specific data/heuristics'],
    inventiveStepHypothesis: 'The combination is non-obvious if it produces a measurable improvement not achievable by simply combining known tools.',
    industrialUse: 'Applicable in the target industry as a deployable product/service.',
    priorArtKeywords: Array.from(new Set([...(skills.slice(0, 3)), 'automation', 'system', 'method', (p.type || 'software')])).slice(0, 8),
    comparableSolutions: ['Search Google Patents + Espacenet for the core method', 'Review top 3 commercial alternatives', 'Check open-source projects in the space'],
    systemDiagramsChecklist: ['System architecture diagram', 'Data flow diagram', 'Sequence diagram for the core method', 'Component interaction diagram'],
    provisionalSpecOutline: ['Title', 'Field of invention', 'Background / problem', 'Summary', 'Detailed description', 'Drawings', 'Claims (draft)', 'Abstract'],
    claimPreparationNotes: ['Draft one independent claim for the core method', 'Add dependent claims for key variations', 'Keep claims tied to a concrete technical effect'],
    documentationChecklist: ['Dated invention log', 'Architecture + flow diagrams', 'Working prototype / demo', 'Test results / metrics', 'Prior-art notes'],
    score,
    patentReadinessScore: total,
    classification,
    risks: ['Software/abstract-idea subject-matter limits in some jurisdictions', 'Possible prior art — search before filing', 'Public disclosure before filing can affect rights'],
  };
}

app.post('/api/creator/ip', requireAuth, generationLimiter, async (req, res) => {
  const p = (req.body && req.body.project) || {};
  const prompt = `You are an IP-readiness assistant (NOT a lawyer). Return ONLY JSON (no prose) with keys: inventionSummary, technicalProblem, technicalSolution, noveltyPoints (array), inventiveStepHypothesis, industrialUse, priorArtKeywords (array), comparableSolutions (array), systemDiagramsChecklist (array), provisionalSpecOutline (array), claimPreparationNotes (array), documentationChecklist (array), score (object ints: novelTechnicalProblem 0-20, uniqueTechnicalSolution 0-25, priorArtDifference 0-20, implementationDepth 0-15, industrialUsefulness 0-10, documentationReadiness 0-10), patentReadinessScore (int 0-100 = sum of score), classification (one of "Portfolio Project","Startup MVP","Research/Innovation Candidate","Patent Review Recommended"), risks (array). Do not claim patentability. Project: ${JSON.stringify({ title: p.title, summary: p.summary, type: p.type, skills: p.skillsCovered || p.skills, problem: p.problemStatement }).slice(0, 2500)}.`;
  const ai = parseJSONLoose(await anthropicJSON(prompt, 2200));
  const report = (ai && ai.score && typeof ai.patentReadinessScore !== 'undefined') ? ai : creatorIpFallback(p);
  res.json({ ok: true, report, generatedBy: (ai && ai.score) ? 'ai' : 'template' });
});

/* Optional external trend sources — best-effort, never blocks the UI. */
app.get('/api/creator/trends', requireAuth, async (req, res) => {
  const out = { github: [], productHunt: [], sources: { github: false, productHunt: !!process.env.PRODUCTHUNT_TOKEN } };
  try {
    const since = new Date(Date.now() - 7 * 864e5).toISOString().slice(0, 10);
    const r = await fetch(`https://api.github.com/search/repositories?q=created:%3E${since}&sort=stars&order=desc&per_page=6`, {
      headers: { 'User-Agent': 'career-autopilot', Accept: 'application/vnd.github+json', ...(process.env.GITHUB_TOKEN ? { Authorization: `Bearer ${process.env.GITHUB_TOKEN}` } : {}) },
    });
    if (r.ok) {
      const d = await r.json();
      out.github = (d.items || []).slice(0, 6).map((it) => ({ name: it.full_name, description: it.description || '', stars: it.stargazers_count, url: it.html_url, language: it.language || '' }));
      out.sources.github = true;
    }
  } catch {}
  res.json({ ok: true, ...out });
});
app.post('/api/projects/analyze-github', requireAuth, generationLimiter, async (req, res) => {
  const { repoUrl, expectedSkills = [], expectedTechStack = [] } = req.body || {};
  const ref = parseRepoRef(repoUrl);
  if (!ref) return res.status(400).json({ ok: false, success: false, error: 'bad_url', message: 'Could not read that GitHub repo URL. Use https://github.com/user/repo, github.com/user/repo or user/repo.' });
  try {
    const meta = await ghFetch(`/repos/${ref.owner}/${ref.repo}`);
    let languages = {};
    try { languages = await ghFetch(`/repos/${ref.owner}/${ref.repo}/languages`); } catch {}
    let rootEntries = [];
    try { rootEntries = await ghFetch(`/repos/${ref.owner}/${ref.repo}/contents?ref=${encodeURIComponent(meta.default_branch || 'main')}`); } catch {}
    let readmeText = '';
    try {
      const rd = await ghFetch(`/repos/${ref.owner}/${ref.repo}/readme`);
      if (rd && rd.content) readmeText = Buffer.from(rd.content, rd.encoding || 'base64').toString('utf8');
    } catch {}

    const files = detectFilesFromRoot(Array.isArray(rootEntries) ? rootEntries : []);

    // Peek at package.json to refine framework detection
    let pkgDeps = '';
    if (files['package.json']) {
      try {
        const pj = await ghFetch(`/repos/${ref.owner}/${ref.repo}/contents/package.json?ref=${encodeURIComponent(meta.default_branch || 'main')}`);
        if (pj && pj.content) pkgDeps = Buffer.from(pj.content, pj.encoding || 'base64').toString('utf8').toLowerCase();
      } catch {}
    }

    const langKeys = Object.keys(languages);
    const detectedTechStack = [];
    const addTech = (t) => { if (!detectedTechStack.includes(t)) detectedTechStack.push(t); };
    langKeys.forEach(addTech);
    if (/\breact\b/.test(pkgDeps)) addTech('React');
    if (/next/.test(pkgDeps)) addTech('Next.js');
    if (/express/.test(pkgDeps)) addTech('Express');
    if (/(^|")node|nodejs/.test(pkgDeps) || files['package.json']) addTech('Node.js');
    if (/typescript/.test(pkgDeps)) addTech('TypeScript');
    if (/tailwind/.test(pkgDeps)) addTech('Tailwind CSS');
    if (files['requirements.txt']) addTech('Python');
    if (files['pom.xml'] || files['build.gradle']) addTech('Java');
    if (files.Dockerfile || files['docker-compose.yml']) addTech('Docker');
    if (files.kubernetes) addTech('Kubernetes');
    if (files.terraform) addTech('Terraform');
    if (files.githubWorkflows) addTech('CI/CD');

    const readmeWords = readmeText.trim().split(/\s+/).filter(Boolean).length;
    const readmeQuality = !files.readme && readmeWords === 0 ? 'missing'
      : readmeWords > 300 ? 'good' : readmeWords > 60 ? 'basic' : 'thin';

    const detectedSkills = Array.from(new Set([
      ...detectedTechStack,
      ...(files.tests ? ['Testing'] : []),
      ...(files.githubWorkflows ? ['GitHub Actions'] : []),
    ]));

    const evidence = [];
    if (files.readme) evidence.push('README present');
    if (files.src) evidence.push('Source folder');
    if (files.tests) evidence.push('Tests folder');
    if (files.githubWorkflows) evidence.push('CI/CD workflows (.github)');
    if (files.Dockerfile || files['docker-compose.yml']) evidence.push('Containerised (Docker)');
    if (files.kubernetes) evidence.push('Kubernetes manifests');
    if (files.terraform) evidence.push('Infrastructure-as-code (Terraform)');
    if (files.deployment) evidence.push('Deployment config');
    if (files.docs) evidence.push('Docs folder');
    if (files.envExample) evidence.push('.env example');

    const warnings = [];
    if (!files.readme) warnings.push('No README detected.');
    if (!files.tests) warnings.push('No tests folder detected.');
    if (!files.githubWorkflows) warnings.push('No CI/CD workflow detected.');

    const recommendations = [];
    if (readmeQuality !== 'good') recommendations.push('Expand the README with setup, screenshots and results.');
    if (!files.tests) recommendations.push('Add a tests/ folder with at least a few unit tests.');
    if (!files.githubWorkflows) recommendations.push('Add a GitHub Actions workflow for build/test on push.');
    if (!files.Dockerfile && !files.deployment) recommendations.push('Add a Dockerfile or deployment config to prove it ships.');

    // githubScore /100
    let githubScore = 0;
    githubScore += files.readme ? (readmeQuality === 'good' ? 18 : readmeQuality === 'basic' ? 12 : 6) : 0;
    githubScore += files.src ? 14 : 0;
    githubScore += files.tests ? 14 : 0;
    githubScore += files.githubWorkflows ? 14 : 0;
    githubScore += (files.Dockerfile || files['docker-compose.yml']) ? 10 : 0;
    githubScore += (files.kubernetes || files.terraform || files.deployment) ? 10 : 0;
    githubScore += langKeys.length >= 2 ? 8 : langKeys.length === 1 ? 4 : 0;
    githubScore += (meta.description ? 4 : 0);
    githubScore += Math.min(8, Math.round((meta.stargazers_count || 0) / 5));
    githubScore = Math.min(100, githubScore);

    const structure = (Array.isArray(rootEntries) ? rootEntries : [])
      .slice(0, 40)
      .map((e) => `${e.type === 'dir' ? '📁' : '📄'} ${e.name}`);

    res.json({
      ok: true,
      success: true,
      repo: {
        owner: ref.owner,
        name: meta.name,
        fullName: meta.full_name,
        description: meta.description || '',
        url: meta.html_url,
        defaultBranch: meta.default_branch,
        stars: meta.stargazers_count || 0,
        forks: meta.forks_count || 0,
        openIssues: meta.open_issues_count || 0,
        license: meta.license ? meta.license.spdx_id : null,
        pushedAt: meta.pushed_at,
        createdAt: meta.created_at,
        topics: meta.topics || [],
      },
      languages,
      detectedTechStack,
      detectedSkills,
      readme: { exists: files.readme, quality: readmeQuality, words: readmeWords },
      files,
      structure,
      evidence,
      warnings,
      recommendations,
      githubScore,
      lastSyncedAt: new Date().toISOString(),
    });
  } catch (err) {
    if (err.code === 'not_found') {
      return res.json({ ok: false, success: false, error: 'not_found', message: 'That repository could not be found or is private. Check the URL or add proof manually.' });
    }
    return res.json({ ok: false, success: false, error: err.code || 'github_error', message: 'GitHub analysis is temporarily unavailable. Add proof manually or try again later.' });
  }
});

/* ============================================================
   PART 2 — LIVE DEPLOYMENT LINK VERIFICATION
   ============================================================ */
app.post('/api/projects/verify-live-link', requireAuth, generationLimiter, async (req, res) => {
  let { liveUrl } = req.body || {};
  liveUrl = String(liveUrl || '').trim();
  if (liveUrl && !/^https?:\/\//i.test(liveUrl)) liveUrl = 'https://' + liveUrl;
  let parsed;
  try { parsed = new URL(liveUrl); } catch {
    return res.status(400).json({ ok: false, success: false, reachable: false, error: 'bad_url', warnings: ['That does not look like a valid URL.'] });
  }
  const started = Date.now();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 9000);
  const warnings = [];
  try {
    let r;
    try {
      r = await fetch(parsed.toString(), { method: 'GET', redirect: 'follow', signal: controller.signal, headers: { 'User-Agent': 'career-autopilot-verifier' } });
    } catch (e) {
      clearTimeout(timer);
      return res.json({ ok: true, success: true, reachable: false, statusCode: 0, finalUrl: parsed.toString(), responseTimeMs: Date.now() - started, checkedAt: new Date().toISOString(), warnings: ['Could not reach the URL (timeout, DNS or CORS/network restriction). Needs manual review.'] });
    }
    const responseTimeMs = Date.now() - started;
    const statusCode = r.status;
    const contentType = r.headers.get('content-type') || '';
    const reachable = statusCode >= 200 && statusCode < 400;
    let title = '';
    let looksLikeApp = false;
    if (/text\/html/i.test(contentType)) {
      const body = await r.text().catch(() => '');
      const m = body.match(/<title[^>]*>([^<]*)<\/title>/i);
      if (m) title = m[1].trim().slice(0, 160);
      looksLikeApp = body.length > 400 && /<(div|main|section|app|script|header)/i.test(body);
      if (!looksLikeApp) warnings.push('Page loaded but looks empty — confirm the deployment is live.');
    } else if (contentType) {
      looksLikeApp = true;
    }
    clearTimeout(timer);
    res.json({ ok: true, success: true, reachable, statusCode, finalUrl: r.url || parsed.toString(), responseTimeMs, title, contentType, looksLikeApp, checkedAt: new Date().toISOString(), warnings });
  } catch (e) {
    clearTimeout(timer);
    res.json({ ok: true, success: true, reachable: false, statusCode: 0, finalUrl: parsed.toString(), responseTimeMs: Date.now() - started, checkedAt: new Date().toISOString(), warnings: ['Verification failed unexpectedly. Needs manual review.'] });
  }
});
}
