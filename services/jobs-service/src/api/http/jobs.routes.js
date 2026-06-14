/* ============================================================================
   /jobs/* — handler bodies + provider/source engine moved VERBATIM from
   legacy/monolith/server.js (~lines 194–1132). Route paths, query params,
   response shapes, status codes, env-var names (JOB_FETCH_TIMEOUT,
   JOB_VERIFY_TIMEOUT, JOB_SEARCH_BUDGET, JOB_CACHE_TTL_MS,
   STRICT_JOB_VERIFICATION, RAPIDAPI_KEY/HOST, JSEARCH_NUM_PAGES, ADZUNA_*,
   SERPAPI_KEY, USAJOBS_*) and external-API fallback/degradation behavior are
   unchanged. This service is stateless (no DB): it wraps public/structured
   job APIs and verifies URLs.

   In the monolith, /jobs is in PROTECTED_PREFIXES (app.use(..., requireAuth)).
   The same auth gate is reproduced here via app.use('/jobs', requireAuth).
   The deterministic filter helpers come from the vendored pure modules
   src/engines/jobFilters.js and src/engines/freshness.js (byte-identical
   copies of the monolith's server/utils/jobFilters.js and freshness.js).
   ============================================================================ */
import { logger } from '@career-autopilot/logger';
import { requireAuth, jobsLimiter } from '@career-autopilot/auth-sdk';
import {
  normalizeWorkMode, matchesWorkMode, normalizeExperienceLevel, matchesExperienceLevel,
  normalizeJobType, matchesJobType,
} from '../../engines/jobFilters.js';
import { maxFreshDaysFromQuery, passesFreshness } from '../../engines/freshness.js';

export function registerJobsRoutes(app) {
  /* '/jobs' is a PROTECTED_PREFIX in the monolith — same gate here. */
  app.use('/jobs', requireAuth);

  const JOB_FETCH_TIMEOUT  = Number(process.env.JOB_FETCH_TIMEOUT  || 6000);
  const JOB_VERIFY_TIMEOUT = Number(process.env.JOB_VERIFY_TIMEOUT || 5000);
  const JOB_SEARCH_BUDGET  = Number(process.env.JOB_SEARCH_BUDGET  || 8000); // overall deadline per source batch
  const JOB_CACHE_TTL_MS   = Number(process.env.JOB_CACHE_TTL_MS   || 90000); // cache identical searches briefly
  const STRICT_JOB_VERIFICATION = process.env.STRICT_JOB_VERIFICATION === '1';
  const RAPIDAPI_KEY = process.env.RAPIDAPI_KEY || process.env.X_RAPIDAPI_KEY || process.env.RAPID_API_KEY || '';
  const RAPIDAPI_HOST = process.env.RAPIDAPI_HOST || 'jsearch.p.rapidapi.com';
  
  /* Small bounded in-memory cache for identical job searches. Cuts repeat latency
     and protects upstream provider quotas from refresh loops. */
  const _jobCache = new Map(); // key -> { at, payload }
  function jobCacheGet(key) {
    const hit = _jobCache.get(key);
    if (hit && Date.now() - hit.at < JOB_CACHE_TTL_MS) return hit.payload;
    if (hit) _jobCache.delete(key);
    return null;
  }
  function jobCacheSet(key, payload) {
    _jobCache.set(key, { at: Date.now(), payload });
    if (_jobCache.size > 200) {
      // evict oldest
      const oldest = [..._jobCache.entries()].sort((a, b) => a[1].at - b[1].at).slice(0, 50);
      for (const [k] of oldest) _jobCache.delete(k);
    }
  }
  /* Race a promise against the overall search budget so one slow source can never
     hang the whole request. */
  function withBudget(promise, ms, fallback) {
    return Promise.race([
      promise,
      new Promise((resolve) => setTimeout(() => resolve(fallback), ms)),
    ]);
  }
  
  /* ============================================================
     SHARED HELPERS
     ============================================================ */
  function stripHtml(x) {
    return String(x || '').replace(/<[^>]+>/g, ' ').replace(/&[a-z#0-9]+;/gi, ' ').replace(/\s+/g, ' ').trim();
  }
  /** Convert any date-ish value to whole-days-old. Returns null when unknown. */
  function ageDays(v) {
    if (v == null || v === '') return null;
    let ms;
    if (typeof v === 'number') ms = v < 2e10 ? v * 1000 : v;           // seconds vs ms epoch
    else {
      const s = String(v).trim();
      // relative strings e.g. "2 days ago", "just posted", "today", "yesterday"
      const low = s.toLowerCase();
      if (/just\s*posted|just\s*now|today|few\s*(hours?|minutes?)\s*ago|^\d+\s*(hour|minute)s?\s*ago/.test(low)) return 0;
      if (/yesterday/.test(low)) return 1;
      const rel = low.match(/(\d+)\+?\s*(day|week|month)s?\s*ago/);
      if (rel) {
        const n = Number(rel[1]);
        const mult = rel[2] === 'week' ? 7 : rel[2] === 'month' ? 30 : 1;
        return n * mult;
      }
      const d = Date.parse(s.replace(/(\d+)(st|nd|rd|th)/gi, '$1')); if (isNaN(d)) return null; ms = d;
    }
    const age = Math.floor((Date.now() - ms) / 86400000);
    return age < 0 ? 0 : age;
  }
  function isoDate(v) { const a = ageDays(v); return a == null ? '' : new Date(Date.now() - a * 86400000).toISOString().slice(0, 10); }
  function humanAge(a) { return a == null ? 'Date unknown' : a <= 0 ? 'Today' : a === 1 ? 'Yesterday' : a + ' days ago'; }
  function normText(x) { return String(x || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim(); }
  function roleTokens(role) {
    return normText(role).split(/\s+/)
      .filter(w => w.length > 2 && !['engineer', 'developer', 'analyst', 'manager', 'intern', 'internship', 'the', 'and', 'for'].includes(w));
  }
  function maxFreshDaysFromQuery_LEGACY_REMOVED() { /* moved to ./freshness.js */ }
  
  async function fetchJson(url, timeout = JOB_FETCH_TIMEOUT, headers = {}) {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), timeout);
    try {
      const r = await fetch(url, { signal: ctrl.signal, headers: { Accept: 'application/json', 'User-Agent': 'CareerAutopilot/3.0 (+job-verification)', ...headers } });
      const text = await r.text();
      let data = null;
      try { data = text ? JSON.parse(text) : {}; } catch { data = { raw: text.slice(0, 500) }; }
      if (!r.ok) {
        const msg = data?.message || data?.error || data?.raw || r.statusText;
        throw new Error(`${r.status} ${r.statusText}: ${String(msg).slice(0, 220)}`);
      }
      return data;
    } finally { clearTimeout(t); }
  }
  
  
  function jsearchFreshness(f) {
    if (f === '24h') return 'today';
    if (f === '3d') return '3days';
    return 'week';
  }
  function jsearchCountry(loc) {
    const s = String(loc || process.env.DEFAULT_JOB_LOCATION || '').toLowerCase();
    if (/india|pune|mumbai|bangalore|bengaluru|hyderabad|delhi|gurgaon|gurugram|noida|chennai|kolkata/.test(s)) return 'in';
    if (/united states|usa|us|new york|california|texas|seattle|austin/.test(s)) return 'us';
    if (/united kingdom|uk|london|england/.test(s)) return 'gb';
    if (/canada|toronto|vancouver/.test(s)) return 'ca';
    return process.env.JSEARCH_COUNTRY || 'in';
  }
  function boardQueryTarget(q) {
    const s = String(q || '').toLowerCase();
    if (s.includes('linkedin')) return 'LinkedIn';
    if (s.includes('indeed')) return 'Indeed';
    if (s.includes('naukri')) return 'Naukri';
    if (s.includes('foundit') || s.includes('monster')) return 'Foundit/Monster';
    if (s.includes('wellfound') || s.includes('startup')) return 'Wellfound';
    if (s.includes('instahyre')) return 'Instahyre';
    if (s.includes('cutshort')) return 'Cutshort';
    if (s.includes('hirist')) return 'Hirist';
    if (s.includes('shine')) return 'Shine';
    if (s.includes('timesjobs')) return 'TimesJobs';
    return 'JSearch';
  }
  
  /* ============================================================
     STRUCTURED JOB SOURCES  (real, public, structured APIs only)
     Each returns a normalised job with a REAL posted date.
     No AI, no invented companies/links/postings anywhere.
     ============================================================ */
  const SOURCES = [
    {
      name: 'Remotive',
      home: 'https://remotive.com',
      description: 'Curated remote jobs API. Returns active listings with a real publication_date.',
      fetch: async (role) => {
        const data = await fetchJson(`https://remotive.com/api/remote-jobs?search=${encodeURIComponent(role || 'software engineer')}&limit=50`);
        return (data.jobs || []).map(x => ({
          title: x.title, company: x.company_name, location: x.candidate_required_location || 'Remote', mode: 'Remote',
          experience: x.job_type || '', salary: x.salary || '', companyType: 'Remote', source: 'Remotive',
          postedDate: isoDate(x.publication_date), postedDays: ageDays(x.publication_date),
          url: x.url, summary: stripHtml(x.description).slice(0, 260), requiredSkills: (x.tags || []).slice(0, 12)
        }));
      }
    },
    {
      name: 'RemoteOK',
      home: 'https://remoteok.com',
      description: 'Remote jobs board API. Active listings with epoch/date posting timestamps.',
      fetch: async (role) => {
        const tags = roleTokens(role).slice(0, 2).join(',') || 'dev';
        const data = await fetchJson(`https://remoteok.com/api?tags=${encodeURIComponent(tags)}`);
        return (Array.isArray(data) ? data.slice(1) : []).map(x => ({   // first element is legal/metadata
          title: x.position, company: x.company, location: x.location || 'Remote', mode: 'Remote',
          experience: '', salary: (x.salary_min || x.salary_max) ? `${x.salary_min || ''}-${x.salary_max || ''}` : '',
          companyType: 'Remote', source: 'RemoteOK',
          postedDate: isoDate(x.date), postedDays: ageDays(x.date),
          url: x.url || x.apply_url, summary: stripHtml(x.description).slice(0, 260), requiredSkills: (x.tags || []).slice(0, 12)
        }));
      }
    },
    {
      name: 'Arbeitnow',
      home: 'https://www.arbeitnow.com',
      description: 'European/global job board API. Active listings with created_at timestamps.',
      fetch: async (role) => {
        const data = await fetchJson('https://www.arbeitnow.com/api/job-board-api');
        const terms = roleTokens(role);
        return (data.data || []).filter(x => {
          const txt = normText(`${x.title} ${x.company_name} ${(x.tags || []).join(' ')}`);
          return !terms.length || terms.some(t => txt.includes(t));
        }).map(x => ({
          title: x.title, company: x.company_name, location: x.location || '—', mode: x.remote ? 'Remote' : 'On-site/Hybrid',
          experience: '', salary: '', companyType: '', source: 'Arbeitnow',
          postedDate: isoDate(x.created_at), postedDays: ageDays(x.created_at),
          url: x.url, summary: stripHtml(x.description).slice(0, 260), requiredSkills: (x.tags || []).slice(0, 12)
        }));
      }
    },
    {
      name: 'Jobicy',
      home: 'https://jobicy.com',
      description: 'Remote jobs API. Active listings with a real pubDate.',
      fetch: async (role) => {
        const data = await fetchJson('https://jobicy.com/api/v2/remote-jobs?count=50');
        const terms = roleTokens(role);
        return (data.jobs || []).filter(x => {
          const txt = normText(`${x.jobTitle} ${x.companyName} ${(x.jobIndustry || []).join(' ')} ${x.jobExcerpt || ''}`);
          return !terms.length || terms.some(t => txt.includes(t));
        }).map(x => ({
          title: x.jobTitle, company: x.companyName, location: x.jobGeo || 'Remote', mode: 'Remote',
          experience: x.jobLevel || '', salary: (x.annualSalaryMin || x.annualSalaryMax) ? `${x.annualSalaryMin || ''}-${x.annualSalaryMax || ''} ${x.salaryCurrency || ''}`.trim() : '',
          companyType: 'Remote', source: 'Jobicy',
          postedDate: isoDate(x.pubDate), postedDays: ageDays(x.pubDate),
          url: x.url, summary: stripHtml(x.jobExcerpt).slice(0, 260),
          requiredSkills: ([]).concat(x.jobType || [], x.jobIndustry || []).slice(0, 12)
        }));
      }
    }
  ];
  
  
  /* Extra structured sources. These expand coverage without allowing AI-generated jobs. */
  SOURCES.push({
    name: 'The Muse',
    home: 'https://www.themuse.com',
    description: 'Public jobs API with publication_date and landing-page links.',
    requiresKey: false,
    fetch: async (role) => {
      const pages = [0, 1];
      const roleTerms = roleTokens(role);
      const batches = await Promise.allSettled(pages.map(p => fetchJson(`https://www.themuse.com/api/public/jobs?page=${p}`)));
      const all = [];
      batches.forEach(r => { if (r.status === 'fulfilled') all.push(...(r.value.results || [])); });
      return all.filter(x => {
        const txt = normText(`${x.name} ${x.company?.name || ''} ${stripHtml(x.contents)} ${(x.categories || []).map(c=>c.name).join(' ')}`);
        return !roleTerms.length || roleTerms.some(t => txt.includes(t));
      }).map(x => ({
        title: x.name,
        company: x.company?.name || '',
        location: (x.locations || []).map(l => l.name).join(', ') || '—',
        mode: /remote/i.test(((x.locations || []).map(l => l.name).join(' ')) + ' ' + stripHtml(x.contents)) ? 'Remote' : 'On-site/Hybrid',
        experience: (x.levels || []).map(l => l.name).join(', '),
        salary: '',
        companyType: (x.categories || []).map(c => c.name).join(', '),
        source: 'The Muse',
        postedDate: isoDate(x.publication_date),
        postedDays: ageDays(x.publication_date),
        url: x.refs?.landing_page || x.refs?.apply || '',
        summary: stripHtml(x.contents).slice(0, 260),
        requiredSkills: (x.categories || []).map(c => c.name).slice(0, 12)
      }));
    }
  });
  
  if (process.env.ADZUNA_APP_ID && process.env.ADZUNA_APP_KEY) {
    SOURCES.push({
      name: 'Adzuna',
      home: 'https://www.adzuna.com',
      description: 'Adzuna jobs API. Requires ADZUNA_APP_ID and ADZUNA_APP_KEY.',
      requiresKey: true,
      fetch: async (role) => {
        const country = (process.env.ADZUNA_COUNTRY || 'in').toLowerCase();
        const qs = new URLSearchParams({
          app_id: process.env.ADZUNA_APP_ID,
          app_key: process.env.ADZUNA_APP_KEY,
          results_per_page: '50',
          sort_by: 'date',
          what: role || 'software engineer'
        });
        const data = await fetchJson(`https://api.adzuna.com/v1/api/jobs/${country}/search/1?${qs.toString()}`);
        return (data.results || []).map(x => ({
          title: x.title,
          company: x.company?.display_name || '',
          location: x.location?.display_name || '—',
          mode: /remote/i.test(`${x.title} ${x.description} ${x.location?.display_name || ''}`) ? 'Remote' : 'On-site/Hybrid',
          experience: '',
          salary: (x.salary_min || x.salary_max) ? `${x.salary_min || ''}-${x.salary_max || ''}` : '',
          companyType: x.category?.label || '',
          source: 'Adzuna',
          postedDate: isoDate(x.created),
          postedDays: ageDays(x.created),
          url: x.redirect_url,
          summary: stripHtml(x.description).slice(0, 260),
          requiredSkills: []
        }));
      }
    });
  }
  
  
  /* ---- RapidAPI JSearch.
     Important fix: do NOT fire 8-10 parallel board-targeted JSearch calls.
     RapidAPI free/test plans commonly return 429 when the app does that.
     We make one broad provider-backed request per user search and infer the
     real publisher from each returned job/apply URL. */
  if (RAPIDAPI_KEY) {
    const JSEARCH_CACHE = new Map();
    SOURCES.push({
      name: 'JSearch',
      home: 'https://rapidapi.com/letscrape-6bRBa3QguO5/api/jsearch',
      description: 'JSearch/RapidAPI jobs API. Broad provider-backed search across LinkedIn, Indeed, Naukri and other publishers when available.',
      requiresKey: true,
      fetch: async (role, ctx = {}) => {
        const loc = (ctx.location || process.env.DEFAULT_JOB_LOCATION || 'India').trim();
        const roleQ = (role || 'software engineer').trim();
        const country = jsearchCountry(loc);
        const freshness = jsearchFreshness(ctx.freshness);
        // diagnostics object shared back to the route (never depends on other sources)
        const diag = (ctx.diag = ctx.diag || {});
        diag.apiKeyDetected = true;
        diag.host = RAPIDAPI_HOST;
        diag.country = country;
  
        // Broad, effective query: "<role> jobs in <location>".
        // Do NOT append board names like LinkedIn/Naukri/Indeed to the query.
        // JSearch treats them as literal keywords and often returns 0 jobs.
        const cleanLoc = /^(in|ind|india)$/i.test(loc) ? 'India' : loc;
        const q = `${roleQ} jobs in ${cleanLoc}`.replace(/\s+/g, ' ').trim();
        diag.query = q;
  
        const cacheKey = JSON.stringify({ q: q.toLowerCase(), country, freshness, loc: cleanLoc.toLowerCase() });
        const ttlMs = Number(process.env.JSEARCH_CACHE_TTL_MS || 10 * 60 * 1000);
        const cached = JSEARCH_CACHE.get(cacheKey);
        if (cached && Date.now() - cached.ts < ttlMs) {
          Object.assign(diag, cached.diag, { cached: true });
          return cached.jobs;
        }
  
        async function callJSearch(query, datePosted) {
          const qs = new URLSearchParams({
            query,
            date_posted: datePosted,
            num_pages: String(Number(process.env.JSEARCH_NUM_PAGES || 1)),
            page: '1',
            country
          });
          const endpoint = `https://${RAPIDAPI_HOST}/search?${qs.toString()}`;
          const ctrl = new AbortController();
          const t = setTimeout(() => ctrl.abort(), JOB_FETCH_TIMEOUT);
          let resp, bodyText = '';
          try {
            resp = await fetch(endpoint, {
              signal: ctrl.signal,
              headers: { Accept: 'application/json', 'X-RapidAPI-Key': RAPIDAPI_KEY, 'X-RapidAPI-Host': RAPIDAPI_HOST }
            });
            bodyText = await resp.text();
          } finally { clearTimeout(t); }
          return { resp, bodyText, query, datePosted };
        }
  
        let resp, bodyText = '', usedQuery = q, usedFreshness = freshness;
        try {
          let result = await callJSearch(q, freshness);
          resp = result.resp; bodyText = result.bodyText;
          diag.reachable = true; diag.statusCode = resp.status;
  
          if (resp.ok) {
            const firstData = bodyText ? JSON.parse(bodyText) : {};
            let firstArr = firstData?.data || firstData?.jobs || [];
            // Fallback only when the API is healthy but the query is too narrow.
            // Keep this to at most 2 extra calls to avoid 429 on free plans.
            if (!firstArr.length && freshness !== 'all') {
              result = await callJSearch(q, 'all');
              resp = result.resp; bodyText = result.bodyText; usedFreshness = 'all';
              diag.statusCode = resp.status;
            }
            if (resp.ok) {
              const secondData = bodyText ? JSON.parse(bodyText) : {};
              const secondArr = secondData?.data || secondData?.jobs || [];
              if (!secondArr.length && /\bjobs?\b/i.test(q)) {
                const q2 = `${roleQ} ${cleanLoc}`.replace(/\s+/g, ' ').trim();
                result = await callJSearch(q2, 'all');
                resp = result.resp; bodyText = result.bodyText; usedQuery = q2; usedFreshness = 'all';
                diag.statusCode = resp.status;
              }
            }
          }
        } catch (e) {
          diag.reachable = false; diag.statusCode = 0;
          diag.errorCode = 'NETWORK';
          diag.errorMessage = `Could not reach JSearch: ${String(e.message || e)}`;
          throw new Error(diag.errorMessage);
        }
  
        diag.query = usedQuery;
        diag.usedFreshness = usedFreshness;
  
        if (resp.status === 401 || resp.status === 403) {
          diag.errorCode = /not subscribed|you are not subscribed|subscribe/i.test(bodyText) ? 'NOT_SUBSCRIBED' : 'INVALID_KEY';
          diag.errorMessage = diag.errorCode === 'NOT_SUBSCRIBED'
            ? 'RapidAPI key valid but NOT subscribed to the JSearch API. Subscribe (free Basic plan works) on RapidAPI.'
            : 'RapidAPI key invalid/unauthorized (401/403). Recheck RAPIDAPI_KEY.';
          throw new Error(diag.errorMessage);
        }
        if (resp.status === 429) {
          diag.errorCode = 'RATE_LIMITED';
          diag.errorMessage = 'JSearch rate limit hit (429). Wait a minute or lower repeated searches; the app now uses one main call plus limited fallback only for zero-result queries.';
          throw new Error(diag.errorMessage);
        }
        if (!resp.ok) {
          diag.errorCode = 'UPSTREAM';
          diag.errorMessage = `JSearch returned HTTP ${resp.status}.`;
          throw new Error(diag.errorMessage);
        }
  
        let data;
        try { data = bodyText ? JSON.parse(bodyText) : {}; }
        catch { diag.errorCode = 'UPSTREAM'; diag.errorMessage = 'JSearch returned a non-JSON response.'; throw new Error(diag.errorMessage); }
  
        const arr = data?.data || data?.jobs || [];
        diag.returnedCount = arr.length;
        diag.firstPublishers = arr.slice(0, 3).map(x => x?.job_publisher || x?.employer_name || 'unknown');
        if (!arr.length) { diag.errorCode = 'NO_RESULTS'; diag.errorMessage = 'JSearch reachable but returned 0 jobs after fallback queries.'; }
  
        const jobs = arr.map(x => {
          const url = x.job_apply_link || x.job_google_link || x.job_offer_url || '';
          const publisher = x.job_publisher || sourceFromUrl(url) || '';
          const postedRaw = x.job_posted_at_datetime_utc || x.job_posted_at_timestamp || x.job_posted_at || x.job_posted_at_string;
          return {
            title: x.job_title,
            company: x.employer_name,
            location: [x.job_city, x.job_state, x.job_country].filter(Boolean).join(', ') || x.job_location || loc || '—',
            mode: x.job_is_remote ? 'Remote' : 'On-site/Hybrid',
            experience: '',
            salary: [x.job_min_salary, x.job_max_salary].filter(Boolean).join('-') || '',
            companyType: x.employer_company_type || '',
            // Honest labelling: provider-backed, NOT a direct board integration.
            source: publisher ? `${publisher} via JSearch` : 'JSearch',
            rawPublisher: publisher || null,
            providerBacked: true,
            sourceProvider: 'JSearch / RapidAPI',
            postedDate: isoDate(postedRaw),
            postedDays: ageDays(postedRaw),
            url,
            summary: stripHtml(x.job_description).slice(0, 260),
            requiredSkills: (x.job_required_skills || []).slice(0, 12)
          };
        }).filter(j => j.url);
        JSEARCH_CACHE.set(cacheKey, { ts: Date.now(), jobs, diag: { ...diag } });
        return jobs;
      }
    });
  }
  
  /* ---- SerpAPI (Google Jobs engine). Requires SERPAPI_KEY. ---- */
  if (process.env.SERPAPI_KEY) {
    SOURCES.push({
      name: 'SerpAPI',
      home: 'https://serpapi.com/google-jobs-api',
      description: 'Google Jobs results via SerpAPI. Runs targeted queries for LinkedIn, Indeed, Naukri, Foundit, Wellfound, Instahyre, Cutshort, Hirist, Shine and TimesJobs.',
      requiresKey: true,
      fetch: async (role, ctx = {}) => {
        const loc = ctx.location || process.env.DEFAULT_JOB_LOCATION || 'India';
        const roleQ = role || 'software engineer';
        const queries = [
          `${roleQ} ${loc}`,
          `${roleQ} LinkedIn jobs ${loc}`,
          `${roleQ} Indeed jobs ${loc}`,
          `${roleQ} Naukri jobs ${loc}`,
          `${roleQ} Foundit Monster jobs ${loc}`,
          `${roleQ} Instahyre Cutshort Hirist jobs ${loc}`,
          `${roleQ} Wellfound startup jobs ${loc}`,
          `${roleQ} Shine TimesJobs ${loc}`
        ];
        const calls = queries.map(q => {
          const qs = new URLSearchParams({ engine: 'google_jobs', q, hl: 'en', api_key: process.env.SERPAPI_KEY });
          if (loc) qs.set('location', loc);
          return fetchJson(`https://serpapi.com/search.json?${qs.toString()}`);
        });
        const settled = await Promise.allSettled(calls);
        const all = [];
        for (const r of settled) if (r.status === 'fulfilled') all.push(...(r.value.jobs_results || []));
        return all.map(x => {
          const apply = x.apply_options?.[0] || {};
          const link = apply.link || x.share_link || x.related_links?.[0]?.link || '';
          const via = apply.title || (x.via || '') || (x.extensions || []).join(' ');
          const src = inferSource({ url: link, source: via }, 'Google Jobs');
          const posted = x.detected_extensions?.posted_at || (x.extensions || []).find(e => /ago|today|yesterday/i.test(e)) || '';
          return {
            title: x.title,
            company: x.company_name,
            location: x.location || '—',
            mode: /remote/i.test(`${x.location} ${x.title} ${x.description}`) ? 'Remote' : 'On-site/Hybrid',
            experience: '',
            salary: x.detected_extensions?.salary || '',
            companyType: '',
            source: src,
            sourceProvider: 'SerpAPI / Google Jobs',
            postedDate: isoDate(posted),
            postedDays: ageDays(posted),
            url: link,
            summary: stripHtml(x.description).slice(0, 260),
            requiredSkills: []
          };
        }).filter(j => j.url);
      }
    });
  }
  
  
  /* ---- USAJobs (US federal government). Requires USAJOBS_API_KEY + USAJOBS_EMAIL. ---- */
  if (process.env.USAJOBS_API_KEY && process.env.USAJOBS_EMAIL) {
    SOURCES.push({
      name: 'USAJobs',
      home: 'https://developer.usajobs.gov',
      description: 'US federal jobs via USAJobs API. Requires USAJOBS_API_KEY and USAJOBS_EMAIL.',
      requiresKey: true,
      fetch: async (role) => {
        const qs = new URLSearchParams({
          Keyword: role || 'software engineer',
          ResultsPerPage: '50',
          DatePosted: '7' // last 7 days; freshness gate trims further to 24h/3d
        });
        const data = await fetchJson(`https://data.usajobs.gov/api/search?${qs.toString()}`, JOB_FETCH_TIMEOUT, {
          'Authorization-Key': process.env.USAJOBS_API_KEY,
          'User-Agent': process.env.USAJOBS_EMAIL,
          'Host': 'data.usajobs.gov'
        });
        const items = data.SearchResult?.SearchResultItems || [];
        return items.map(it => {
          const d = it.MatchedObjectDescriptor || {};
          const pay = d.PositionRemuneration?.[0];
          const salary = pay ? `${pay.MinimumRange}-${pay.MaximumRange} ${pay.RateIntervalCode || ''}`.trim() : '';
          const start = d.PositionStartDate || d.PublicationStartDate || '';
          return {
            title: d.PositionTitle,
            company: d.OrganizationName || 'US Federal Government',
            location: (d.PositionLocationDisplay || (d.PositionLocation?.[0]?.LocationName)) || 'United States',
            mode: /remote|telework/i.test(JSON.stringify(d.PositionLocation || '')) ? 'Remote' : 'On-site/Hybrid',
            experience: '',
            salary,
            companyType: 'Government',
            source: 'USAJobs',
            postedDate: isoDate(start),
            postedDays: ageDays(start),
            url: d.PositionURI || d.ApplyURI?.[0],
            summary: stripHtml(d.UserArea?.Details?.JobSummary || d.QualificationSummary).slice(0, 260),
            requiredSkills: []
          };
        }).filter(j => j.url);
      }
    });
  }
  
  /* ============================================================
     FILTERS / DE-DUPE
     ============================================================ */
  function jobKey(j) {
    const url = String(j.url || '').split('?')[0].toLowerCase();
    return url || `${normText(j.title)}|${normText(j.company)}|${normText(j.location)}`;
  }
  function sourceFromUrl(u) {
    try {
      const h = new URL(u).hostname.replace(/^www\./, '').toLowerCase();
      if (h.includes('linkedin')) return 'LinkedIn';
      if (h.includes('indeed')) return 'Indeed';
      if (h.includes('naukri')) return 'Naukri';
      if (h.includes('foundit') || h.includes('monster')) return 'Foundit/Monster';
      if (h.includes('wellfound') || h.includes('angel.co')) return 'Wellfound';
      if (h.includes('instahyre')) return 'Instahyre';
      if (h.includes('cutshort')) return 'Cutshort';
      if (h.includes('hirist')) return 'Hirist';
      if (h.includes('shine')) return 'Shine';
      if (h.includes('timesjobs')) return 'TimesJobs';
      if (h.includes('remotive')) return 'Remotive';
      if (h.includes('remoteok')) return 'RemoteOK';
      if (h.includes('arbeitnow')) return 'Arbeitnow';
      if (h.includes('jobicy')) return 'Jobicy';
      if (h.includes('themuse')) return 'The Muse';
      if (h.includes('adzuna')) return 'Adzuna';
      if (h.includes('usajobs')) return 'USAJobs';
      return h;
    } catch { return ''; }
  }
  const JOB_BOARD_TARGETS = [
    'LinkedIn','Indeed','Naukri','Foundit/Monster','Wellfound','Instahyre','Cutshort','Hirist','Shine','TimesJobs',
    'Adzuna','JSearch','SerpAPI','The Muse','Arbeitnow','Jobicy','Remotive','RemoteOK','USAJobs'
  ];
  function sourceKey(x) { return normText(x).replace(/monster/g, 'foundit').replace(/\s+/g, ''); }
  function requestedSources(req) {
    const raw = String(req.query.sources || '').split(',').map(s => s.trim()).filter(Boolean);
    if (!raw.length || raw.some(s => /^all$/i.test(s))) return null;
    const set = new Set(raw.map(sourceKey));
    return set;
  }
  function sourceAllowed(name, set) {
    if (!set) return true;
    const k = sourceKey(name);
    if (set.has(k)) return true;
    if (k === 'founditfoundit' && set.has('foundit')) return true;
    return false;
  }
  function inferSource(job, fallback = '') {
    // Provider-backed jobs (JSearch/SerpAPI) must KEEP their honest "X via JSearch" label,
    // never be relabelled as a direct LinkedIn/Naukri/Indeed integration.
    if (job && (job.providerBacked || / via (JSearch|SerpAPI)/i.test(String(job.source || '')))) {
      return job.source || fallback || 'via JSearch';
    }
    const fromUrl = sourceFromUrl(job.url || '');
    const txt = `${job.source || ''} ${job.publisher || ''} ${job.sourceName || ''} ${job.via || ''}`.toLowerCase();
    for (const n of JOB_BOARD_TARGETS) if (txt.includes(n.toLowerCase().split('/')[0])) return n;
    return fromUrl || fallback || 'Structured source';
  }
  function balancedBySource(arr, limit) {
    const buckets = new Map();
    for (const j of arr) {
      const k = j.source || 'Other';
      if (!buckets.has(k)) buckets.set(k, []);
      buckets.get(k).push(j);
    }
    for (const b of buckets.values()) b.sort((a,b)=>(a.postedDays??99)-(b.postedDays??99));
    const out = [];
    while (out.length < limit && [...buckets.values()].some(b => b.length)) {
      for (const [k,b] of buckets) {
        if (b.length && out.length < limit) out.push(b.shift());
      }
    }
    return out;
  }
  function configuredSources() {
    const activeNames = new Set(SOURCES.map(s => s.name));
    return JOB_BOARD_TARGETS.map(name => {
      let active = activeNames.has(name);
      let integration = active ? 'direct/public API' : 'requires API/search provider';
      let reason = active ? '' : 'Not directly queryable from Vercel without an approved API or search-provider key.';
      if (['LinkedIn','Indeed','Naukri','Foundit/Monster','Wellfound','Instahyre','Cutshort','Hirist','Shine','TimesJobs'].includes(name)) {
        active = !!(process.env.SERPAPI_KEY || RAPIDAPI_KEY);
        integration = active ? 'via SerpAPI/JSearch search provider' : 'inactive: set SERPAPI_KEY or RAPIDAPI_KEY';
        reason = active ? '' : 'These boards block/limit unauthenticated scraping; configure SERPAPI_KEY or RAPIDAPI_KEY for compliant discovery.';
      }
      return { source: name, active, integration, reason };
    });
  }
  function validRoleMatch(job, role) {
    const terms = roleTokens(role);
    if (!terms.length) return true;
    const txt = normText(`${job.title} ${job.summary} ${(job.requiredSkills || []).join(' ')}`);
    return terms.some(t => txt.includes(t));
  }
  function validLocationMatch(job, loc) {
    const q = normText(loc);
    if (!q) return true;                       // no location filter → everything passes
  
    const hay = normText(`${job.location} ${job.summary} ${job.mode}`);
  
    // Country / region aliases so "usa" matches "united states", "uk" matches "england", etc.
    const ALIASES = {
      india: ['india', 'bharat', 'bengaluru', 'bangalore', 'mumbai', 'delhi', 'hyderabad', 'pune', 'chennai', 'noida', 'gurgaon', 'gurugram', 'kolkata', 'ahmedabad'],
      usa: ['united states', 'usa', 'u s', 'us only', 'us based', 'america', 'american', 'new york', 'san francisco', 'texas', 'california'],
      us: ['united states', 'usa', 'u s', 'us only', 'us based', 'america', 'american'],
      'united states': ['united states', 'usa', 'u s', 'america', 'american'],
      uk: ['united kingdom', 'uk', 'england', 'britain', 'london', 'scotland', 'wales'],
      'united kingdom': ['united kingdom', 'uk', 'england', 'britain', 'london'],
      canada: ['canada', 'canadian', 'toronto', 'vancouver', 'ontario'],
      germany: ['germany', 'deutschland', 'berlin', 'munich'],
      australia: ['australia', 'sydney', 'melbourne', 'brisbane'],
      singapore: ['singapore'],
      europe: ['europe', 'european', 'eu', 'emea'],
    };
  
    const first = q.split(' ')[0];
    const terms = new Set([q, first]);
    (ALIASES[q] || ALIASES[first] || []).forEach(t => terms.add(normText(t)));
  
    // Explicit country / city / region match anywhere in the listing.
    for (const t of terms) { if (t && hay.includes(t)) return true; }
  
    // Truly global / location-agnostic listings are valid for any country search.
    // This covers explicit "worldwide/anywhere" AND bare "Remote" with no specific geography.
    // A job tied to a DIFFERENT specific region (e.g. "Remote – US only", "Europe") will NOT
    // reach here, so it is correctly excluded from a mismatched country search.
    const locNorm = normText(job.location);
    if (!locNorm || locNorm === 'remote' || locNorm === 'remote remote') return true;
    if (/\bworldwide\b|\banywhere\b|\bglobal\b|\bany location\b|\blocation independent\b|\bremote any\b/.test(hay)) return true;
  
    return false;
  }
  /* Work-mode/experience/job-type matching now lives in the pure module
     server/utils/jobFilters.js (legacy validModeMatch removed — it could not
     match the canonical or legacy frontend values like 'On-site/Hybrid'). */
  
  /* ============================================================
     URL VERIFICATION
     - 2xx / clean redirect            -> verified, level 'live'   (link confirmed reachable & open)
     - 404 / 410 / gone / expired URL  -> REJECT                   (broken / expired)
     - 403 / 405 / 429 / timeout       -> verified, level 'source' (bot-blocked: cannot crawl, but the
                                                                     structured source lists it as active
                                                                     and it has a real fresh date)
     ============================================================ */
  async function verifyJobUrl(url, timeout = JOB_VERIFY_TIMEOUT) {
    if (!url || !/^https?:\/\//i.test(url)) return { ok: false, level: null, reason: 'missing/invalid URL', status: 0 };
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), timeout);
    const headers = {
      'User-Agent': 'Mozilla/5.0 (compatible; CareerAutopilot/3.0)',
      'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8'
    };
    try {
      let r;
      try { r = await fetch(url, { method: 'HEAD', redirect: 'follow', signal: ctrl.signal, headers }); }
      catch { r = await fetch(url, { method: 'GET', redirect: 'follow', signal: ctrl.signal, headers }); }
      const finalUrl = r.url || url;
      if (/\/(expired|closed|no-longer|not[-_]?found|404|410)\b/i.test(finalUrl))
        return { ok: false, level: null, reason: 'final URL indicates expired/closed', status: r.status, finalUrl };
      if (r.status === 404 || r.status === 410 || r.status === 451)
        return { ok: false, level: null, reason: `dead/expired link (HTTP ${r.status})`, status: r.status, finalUrl };
      if (r.status >= 200 && r.status < 400)
        return { ok: true, level: 'live', reason: `reachable (HTTP ${r.status})`, status: r.status, finalUrl };
      if ([401, 403, 405, 429].includes(r.status)) {
        if (STRICT_JOB_VERIFICATION) return { ok: false, level: null, reason: `cannot confirm live page (HTTP ${r.status}) in strict mode`, status: r.status, finalUrl };
        return { ok: true, level: 'source', reason: `bot-blocked (HTTP ${r.status}); source-listed active`, status: r.status, finalUrl };
      }
      return { ok: false, level: null, reason: `unexpected HTTP ${r.status}`, status: r.status, finalUrl };
    } catch (e) {
      if (e.name === 'AbortError') {
        if (STRICT_JOB_VERIFICATION) return { ok: false, level: null, reason: 'verify timeout in strict mode', status: 0 };
        return { ok: true, level: 'source', reason: 'verify timeout; source-listed active', status: 0 };
      }
      if (STRICT_JOB_VERIFICATION) return { ok: false, level: null, reason: `verify error (${e.message || e}) in strict mode`, status: 0 };
      return { ok: true, level: 'source', reason: `verify error (${e.message || e}); source-listed active`, status: 0 };
    } finally { clearTimeout(t); }
  }
  async function verifyMany(jobs, concurrency = 6) {
    const out = []; let i = 0;
    async function worker() {
      while (i < jobs.length) {
        const idx = i++; const j = jobs[idx];
        const v = await verifyJobUrl(j.url);
        out[idx] = { ...j, verified: v.ok, exists: v.ok, verifyLevel: v.level, verifyReason: v.reason, verifyStatus: v.status, url: v.finalUrl || j.url };
      }
    }
    await Promise.all(Array.from({ length: Math.min(concurrency, jobs.length || 1) }, worker));
    return out;
  }
  
  
  /* ============================================================
     GET /jobs/diagnostics — sanitized provider health
     ============================================================ */
  app.get('/jobs/diagnostics', async (req, res) => {
    const role = req.query.role || 'software engineer';
    const location = req.query.location || process.env.DEFAULT_JOB_LOCATION || 'India';
    const out = { time: new Date().toISOString(), env: { rapidapiConfigured: !!RAPIDAPI_KEY, serpapiConfigured: !!process.env.SERPAPI_KEY, rapidapiHost: RAPIDAPI_HOST }, checks: [] };
    if (RAPIDAPI_KEY) {
      try {
        const qs = new URLSearchParams({ query: `${role} ${location}`, date_posted: '3days', num_pages: '1', page: '1', country: jsearchCountry(location) });
        const d = await fetchJson(`https://${RAPIDAPI_HOST}/search?${qs.toString()}`, JOB_FETCH_TIMEOUT, { 'X-RapidAPI-Key': RAPIDAPI_KEY, 'X-RapidAPI-Host': RAPIDAPI_HOST });
        out.checks.push({ provider: 'JSearch / RapidAPI', ok: true, count: (d.data || []).length, message: 'API reachable' });
      } catch (e) {
        out.checks.push({ provider: 'JSearch / RapidAPI', ok: false, count: 0, message: String(e.message || e).replace(RAPIDAPI_KEY, '[redacted]') });
      }
    } else out.checks.push({ provider: 'JSearch / RapidAPI', ok: false, count: 0, message: 'RAPIDAPI_KEY missing' });
    res.json(out);
  });
  
  /* ============================================================
     GET /jobs/sources  — list configured structured sources
     ============================================================ */
  app.get('/jobs/sources', (req, res) => {
    const configured = configuredSources();
    res.json({
      sources: configured,
      activeSources: configured.filter(s => s.active).map(s => s.source),
      inactiveSources: configured.filter(s => !s.active).map(s => ({ source: s.source, reason: s.reason })),
      aiJobGeneration: false,
      note: 'Only structured/API-backed job sources are used. LinkedIn/Indeed/Naukri-style boards require SERPAPI_KEY or RAPIDAPI_KEY; scraping is intentionally not used.'
    });
  });
  
  /* ============================================================
     POST /jobs/verify  — verify one or many job URLs
     body: { url } | { jobs: [{ url, ... }] }
     ============================================================ */
  app.post('/jobs/verify', async (req, res) => {
    try {
      const body = req.body || {};
      let jobs = [];
      if (Array.isArray(body.jobs)) jobs = body.jobs.filter(j => j && j.url);
      else if (body.url) jobs = [{ url: body.url }];
      if (!jobs.length) return res.status(400).json({ error: 'Provide { url } or { jobs: [{ url }] }' });
      const verified = await verifyMany(jobs.slice(0, 50));
      res.json({
        verifiedAt: new Date().toISOString(),
        results: verified.map(j => ({
          url: j.url, verified: j.verified, exists: j.exists, verifyLevel: j.verifyLevel,
          status: j.verifyStatus, reason: j.verifyReason
        }))
      });
    } catch (e) {
      res.status(500).json({ error: e.message || String(e) });
    }
  });
  
  /* ============================================================
     GET /jobs/search  — fetch -> normalise -> freshness gate ->
     filter -> de-dupe -> verify URLs -> return only verified jobs
     query: role, location, mode, freshness(24h|3d|7d), limit, verify(0|1)
     ============================================================ */
  app.get('/jobs/search', jobsLimiter, async (req, res) => {
    try {
      const role = req.query.role || 'software engineer';
      const loc = req.query.location || '';
      // Canonical filters. normalizeWorkMode maps legacy values
      // ('Any'/'Remote'/'On-site/Hybrid') so old clients keep working.
      const mode = normalizeWorkMode(req.query.mode);
      const experience = normalizeExperienceLevel(req.query.experience);
      const jobType = normalizeJobType(req.query.jobType);
      const maxDays = maxFreshDaysFromQuery(req.query.freshness || '7d');
      const limit = Math.max(1, Math.min(40, Number(req.query.limit || 12)));
      const verify = req.query.verify !== '0';
      const strict = req.query.strict != null
        ? (req.query.strict === '1' || req.query.strict === 'true')
        : STRICT_JOB_VERIFICATION;
      const selected = requestedSources(req);
  
      // Serve identical recent searches from cache (cuts latency, protects quotas).
      const cacheKey = JSON.stringify({ role, loc, mode, experience, jobType, maxDays, limit, verify, strict, selected: selected ? [...selected].sort() : null });
      const cached = jobCacheGet(cacheKey);
      if (cached) return res.json({ ...cached, cached: true });
  
      const ctx = { role, location: loc, mode, freshness: req.query.freshness || '7d', selectedSources: selected, strict, diag: {} };
  
      const runnable = SOURCES.filter(s => !selected || sourceAllowed(s.name, selected) || ['SerpAPI','JSearch'].includes(s.name));
      // Each source already has its own per-fetch timeout; the overall budget is a
      // hard ceiling so one hung source can never stall the whole response.
      const settled = await withBudget(
        Promise.allSettled(runnable.map(s => s.fetch(role, ctx))),
        JOB_SEARCH_BUDGET,
        runnable.map(() => ({ status: 'fulfilled', value: [] })),
      );
      const configured = configuredSources();
      const sources = configured.map(x => ({ source: x.source, ok: false, count: 0, active: x.active, integration: x.integration, reason: x.reason || '' }));
      const sourceIndex = new Map(sources.map((s, i) => [sourceKey(s.source), i]));
      let jobs = [];
      runnable.forEach((src, i) => {
        const r = settled[i];
        if (r.status === 'fulfilled') {
          const arr = (r.value || []).map(j => ({ ...j, source: inferSource(j, src.name) }));
          jobs.push(...arr);
          const grouped = new Map();
          arr.forEach(j => grouped.set(j.source, (grouped.get(j.source) || 0) + 1));
          for (const [name, count] of grouped) {
            const ix = sourceIndex.get(sourceKey(name));
            if (ix != null) { sources[ix].ok = true; sources[ix].active = true; sources[ix].count += count; sources[ix].reason = ''; }
            else sources.push({ source: name, ok: true, active: true, count, integration: src.name, reason: '' });
          }
          const pix = sourceIndex.get(sourceKey(src.name));
          if (pix != null && !grouped.size) { sources[pix].ok = true; sources[pix].active = true; }
        } else {
          const ix = sourceIndex.get(sourceKey(src.name));
          if (ix != null) { sources[ix].ok = false; sources[ix].active = true; sources[ix].error = r.reason?.message || String(r.reason); }
          else sources.push({ source: src.name, ok: false, active: true, count: 0, error: r.reason?.message || String(r.reason) });
        }
      });
      if (selected) jobs = jobs.filter(j => sourceAllowed(j.source, selected));
  
      const audit = [];
      const seen = new Set();
      let candidates = [];
      for (const j of jobs) {
        j.source = inferSource(j, j.source || sourceFromUrl(j.url));
        let reason = '';
        if (!j.title || !j.company) reason = 'missing title/company';
        else if (!j.url || !/^https?:\/\//i.test(j.url)) reason = 'missing direct job URL';
        else {
          const fr = passesFreshness(typeof j.postedDays === 'number' ? j.postedDays : null, req.query.freshness || '7d');
          if (!fr.ok) reason = fr.reason;
          else if (!validRoleMatch(j, role)) reason = 'role mismatch';
          else if (!validLocationMatch(j, loc)) reason = 'location mismatch';
          else if (!matchesWorkMode(j, mode)) reason = `work mode mismatch (filter: ${mode})`;
          else if (!matchesExperienceLevel(j, experience)) reason = `experience level mismatch (filter: ${experience})`;
          else if (!matchesJobType(j, jobType)) reason = `job type mismatch (filter: ${jobType})`;
        }
        const k = jobKey(j);
        if (!reason && seen.has(k)) reason = 'duplicate';
        // One audit row per job, mutated in place later if it goes to verification.
        const row = {
          title: j.title || '—', company: j.company || '—', source: j.source || '—',
          postedDate: j.postedDate || '(none)', ageDays: typeof j.postedDays === 'number' ? j.postedDays : 'unknown',
          decision: reason ? 'EXCLUDED' : 'CANDIDATE', reason: reason || 'passed filters; pending URL verification'
        };
        audit.push(row);
        if (!reason) { seen.add(k); j._auditRow = row; candidates.push(j); }
      }
  
      // newest first, then balanced by source so RemoteOK/Remotive cannot dominate the returned set
      candidates.sort((a, b) => (a.postedDays ?? 99) - (b.postedDays ?? 99));
      const balanced = balancedBySource(candidates, limit * 2);
      const chosenKeys = new Set(balanced.map(j => jobKey(j)));
      const overflow = candidates.filter(j => !chosenKeys.has(jobKey(j)));
      overflow.forEach(j => { if (j._auditRow) { j._auditRow.decision = 'EXCLUDED'; j._auditRow.reason = `beyond balanced result cap (${limit})`; } });
      candidates = balanced;
  
      let kept = candidates;
      if (verify) {
        const checked = await verifyMany(candidates, 6);
        kept = [];
        for (const j of checked) {
          const row = j._auditRow;
          if (j.verified) {
            kept.push(j);
            if (row) { row.decision = 'INCLUDED'; row.reason = j.verifyLevel === 'live' ? 'verified open (URL reachable)' : 'source-listed active (URL not crawlable)'; }
          } else if (row) {
            row.decision = 'EXCLUDED'; row.reason = `URL verification failed: ${j.verifyReason}`;
          }
        }
      } else {
        candidates.forEach(j => { if (j._auditRow) { j._auditRow.decision = 'INCLUDED'; j._auditRow.reason = 'structured-source job (verification disabled)'; } });
      }
  
      kept.sort((a, b) => (a.postedDays ?? 99) - (b.postedDays ?? 99));
      kept = balancedBySource(kept, limit);
      // Provider-backed board targets are not direct API calls; do not label them as failed merely because
      // JSearch/SerpAPI did not return that exact board in this query.
      // Honest per-source status. A board is NEVER marked "ready"/active unless it
      // actually returned jobs in THIS search. Provider-backed boards that returned
      // nothing are reported as no_results, not ready.
      for (const s of sources) {
        if (s.ok && Number(s.count || 0) > 0) {
          s.status = 'fetched';
        } else if (s.error) {
          s.status = 'failed';
          s.reason = s.error;
        } else if (/SerpAPI|JSearch|search provider/i.test(s.integration || '')) {
          s.active = false;
          s.status = 'no_results';
          s.reason = 'No jobs from this board in this search (discovery runs via JSearch/SerpAPI, not a direct integration).';
        } else {
          s.active = false;
          s.status = 'inactive';
        }
      }
      // strip internal helper before returning
      kept.forEach(j => { delete j._auditRow; });
  
      const payload = {
        jobs: kept, sources, audit, verified: verify,
        filters: { mode, experience, jobType, freshness: req.query.freshness || '7d' },
        diagnostics: {
          apiKeyDetected: !!RAPIDAPI_KEY,
          host: RAPIDAPI_HOST,
          country: ctx.diag.country || jsearchCountry(loc),
          query: ctx.diag.query || `${role} jobs in ${loc}`,
          jsearchReachable: ctx.diag.reachable ?? null,
          statusCode: ctx.diag.statusCode ?? null,
          returnedCount: ctx.diag.returnedCount ?? 0,
          firstPublishers: ctx.diag.firstPublishers || [],
          strictFreshness: strict,
          errorCode: ctx.diag.errorCode || (!RAPIDAPI_KEY ? 'MISSING_KEY' : null),
          errorMessage: ctx.diag.errorMessage || (!RAPIDAPI_KEY ? 'RAPIDAPI_KEY not set. Add it in .env / Vercel env vars and subscribe to JSearch on RapidAPI.' : null)
        },
        sourceSummary: {
          active: sources.filter(s => s.active).map(s => s.source),
          inactive: sources.filter(s => !s.active).map(s => ({ source: s.source, reason: s.reason })),
          returned: Object.fromEntries([...new Set(kept.map(j => j.source))].map(src => [src, kept.filter(j => j.source === src).length]))
        },
        freshnessDays: maxDays, fetchedAt: new Date().toISOString(),
        note: verify ? 'Only structured-source jobs that passed URL verification are returned. No AI-generated jobs.'
                     : 'URL verification disabled (verify=0). Still structured-source only — no AI-generated jobs.'
      };
      jobCacheSet(cacheKey, payload);
      res.json(payload);
    } catch (e) {
      logger.error('Job search failed', { message: e.message });
      res.status(500).json({ error: 'job_search_failed', message: 'Job search failed. Please try again.' });
    }
  });
}
