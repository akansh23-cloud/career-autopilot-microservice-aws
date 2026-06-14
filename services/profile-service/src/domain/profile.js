/* Extracted VERBATIM from legacy/monolith/server.js (~lines 1266–1318):
   LinkedIn URL validation and job-preference sanitization. */

export function validateLinkedInUrl(raw) {
  let url = String(raw || '').trim();
  if (!url) return { ok: false, error: 'Please paste your LinkedIn profile URL.' };
  if (!/^https?:\/\//i.test(url)) url = 'https://' + url;       // tolerate "linkedin.com/in/..."
  let u;
  try { u = new URL(url); } catch { return { ok: false, error: 'That does not look like a valid URL.' }; }
  const host = u.hostname.toLowerCase().replace(/^www\./, '');
  const okHost = host === 'linkedin.com' || host.endsWith('.linkedin.com');
  const okPath = /^\/(in|pub|profile)\/[^/]+/i.test(u.pathname);
  if (!okHost) return { ok: false, error: 'URL must be a linkedin.com address.' };
  if (!okPath) return { ok: false, error: 'Use your public profile URL, e.g. linkedin.com/in/your-name.' };
  // Normalise: strip query/hash, drop trailing slash.
  const clean = `https://www.linkedin.com${u.pathname.replace(/\/+$/, '')}`;
  return { ok: true, url: clean };
}

export const WORK_MODES = ['Any', 'Remote', 'Hybrid', 'On-site'];
export const EXPERIENCE_LEVELS = ['Any', 'Student / Intern', 'Fresher (0-1 yr)', 'Junior (1-3 yr)', 'Mid (3-6 yr)', 'Senior (6+ yr)'];

export function asCleanArray(v, max = 25) {
  if (Array.isArray(v)) return v.map(x => String(x).trim()).filter(Boolean).slice(0, max);
  if (typeof v === 'string') return v.split(',').map(s => s.trim()).filter(Boolean).slice(0, max);
  return [];
}

export function sanitizePreferences(body = {}) {
  const errors = [];
  const titles = asCleanArray(body.titles ?? body.jobTitles, 12);
  const skills = asCleanArray(body.skills, 40);
  const portals = asCleanArray(body.portals ?? body.preferredPortals, 20);
  const locations = asCleanArray(body.locations, 12);
  let workMode = String(body.workMode ?? body.mode ?? 'Any').trim();
  if (!WORK_MODES.includes(workMode)) workMode = 'Any';
  let experienceLevel = String(body.experienceLevel ?? body.experience ?? 'Any').trim();
  if (!EXPERIENCE_LEVELS.includes(experienceLevel)) experienceLevel = 'Any';
  const salaryMin = body.salaryMin === '' || body.salaryMin == null ? '' : Number(body.salaryMin);
  const salaryMax = body.salaryMax === '' || body.salaryMax == null ? '' : Number(body.salaryMax);
  if (salaryMin !== '' && (!Number.isFinite(salaryMin) || salaryMin < 0)) errors.push('Minimum salary must be a positive number.');
  if (salaryMax !== '' && (!Number.isFinite(salaryMax) || salaryMax < 0)) errors.push('Maximum salary must be a positive number.');
  if (salaryMin !== '' && salaryMax !== '' && Number.isFinite(salaryMin) && Number.isFinite(salaryMax) && salaryMin > salaryMax)
    errors.push('Minimum salary cannot be greater than maximum salary.');
  const prefs = {
    titles, locations, workMode, experienceLevel,
    salaryMin: salaryMin === '' ? '' : salaryMin,
    salaryMax: salaryMax === '' ? '' : salaryMax,
    salaryCurrency: String(body.salaryCurrency || 'INR').trim().slice(0, 8) || 'INR',
    skills, portals,
    updatedAt: new Date().toISOString()
  };
  // "Completed" once a student has given the basics that power matching.
  prefs.completed = titles.length > 0 && (locations.length > 0 || workMode !== 'Any');
  return { errors, prefs };
}

/* Session-stored profile bucket — verbatim from server.js. */
export function getProfile(req) {
  req.session.profile = req.session.profile || { linkedin: null, preferences: null };
  return req.session.profile;
}
