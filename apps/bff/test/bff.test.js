import { test, after } from 'node:test';
import assert from 'node:assert';
import http from 'node:http';
import { resolveUpstream, ROUTE_RULES, SERVICE_ENV } from '../src/routes.js';
import { createServer } from '../src/server.js';

/* ---------------- routing table resolution ---------------- */
const ENV = {
  MONOLITH_URL: 'http://mono:3000',
  AUTH_SERVICE_URL: 'http://auth:4001',
  PROFILE_SERVICE_URL: 'http://profile:4002',
  BILLING_SERVICE_URL: 'http://billing:4012',
  SUPPORT_SERVICE_URL: 'http://support:4013',
  ADMIN_OPS_SERVICE_URL: 'http://adminops:4014',
};

test('extracted prefixes route to their services', () => {
  assert.strictEqual(resolveUpstream('/auth/me', ENV).upstream, ENV.AUTH_SERVICE_URL);
  assert.strictEqual(resolveUpstream('/auth/google/callback', ENV).upstream, ENV.AUTH_SERVICE_URL);
  assert.strictEqual(resolveUpstream('/apply/linkedin/submit', ENV).upstream, ENV.AUTH_SERVICE_URL);
  assert.strictEqual(resolveUpstream('/profile/career', ENV).upstream, ENV.PROFILE_SERVICE_URL);
  assert.strictEqual(resolveUpstream('/api/user/state', ENV).upstream, ENV.PROFILE_SERVICE_URL);
  assert.strictEqual(resolveUpstream('/api/payments/webhook', ENV).upstream, ENV.BILLING_SERVICE_URL);
  assert.strictEqual(resolveUpstream('/support/tickets/my', ENV).upstream, ENV.SUPPORT_SERVICE_URL);
  assert.strictEqual(resolveUpstream('/api/admin/users/42/visibility', ENV).upstream, ENV.ADMIN_OPS_SERVICE_URL);
  assert.strictEqual(resolveUpstream('/api/account/export', ENV).upstream, ENV.ADMIN_OPS_SERVICE_URL);
  assert.strictEqual(resolveUpstream('/api/health', ENV).upstream, ENV.ADMIN_OPS_SERVICE_URL);
  assert.strictEqual(resolveUpstream('/api/ready', ENV).upstream, ENV.ADMIN_OPS_SERVICE_URL);
});

test('domain-owned admin paths stay on the monolith', () => {
  for (const p of ['/api/admin/projects/9/verify', '/api/admin/marketplace/3/feature',
    '/api/admin/inspirations/1/hide', '/api/admin/verification-queue', '/api/admin/readiness-overview']) {
    assert.strictEqual(resolveUpstream(p, ENV).upstream, ENV.MONOLITH_URL, p);
  }
});

test('domains fall back to the monolith until their URL is set', () => {
  // Every Sprint A + Sprint B service is "migrated" in the table, but with no
  // *_SERVICE_URL configured each still resolves to the monolith (zero-risk
  // default). Proxied (service:null) paths always resolve to the monolith.
  for (const p of ['/jobs/search', '/api/resume/analyze', '/api/projects/submit', '/contacts/find',
    '/api/marketplace/listings', '/api/patents/ideas', '/api/integrations/github/status',
    '/api/skills/xp', '/api/network/posts', '/api/recruiter/candidates', '/api/readiness',
    '/api/problem-intelligence/discover', '/ai/messages',
    '/dashboard/summary', '/opportunities/search', '/api/intelligence/sources',
    '/api/inspirations', '/api/roadmaps', '/health', '/health/db']) {
    assert.strictEqual(resolveUpstream(p, ENV).upstream, ENV.MONOLITH_URL, p);
  }
});

test('a migrated domain cuts over the moment its URL is configured', () => {
  const env2 = { ...ENV, JOBS_SERVICE_URL: 'http://jobs:4004' };
  assert.strictEqual(resolveUpstream('/jobs/search', env2).upstream, 'http://jobs:4004');
});

test('Sprint A services cut over when their *_SERVICE_URL is set', () => {
  const env2 = {
    ...ENV,
    RESUME_SERVICE_URL: 'http://resume-service:4003',
    JOBS_SERVICE_URL: 'http://jobs-service:4004',
    TRACKER_SERVICE_URL: 'http://tracker-service:4005',
    CAREER_INTELLIGENCE_SERVICE_URL: 'http://career-intelligence-service:4009',
    OUTREACH_SERVICE_URL: 'http://outreach-service:4010',
  };
  const cases = [
    ['/api/resume/analyze', 'http://resume-service:4003'],
    ['/api/resume/versions', 'http://resume-service:4003'],
    ['/api/templates/analyze-custom-template', 'http://resume-service:4003'],
    ['/jobs/search', 'http://jobs-service:4004'],
    ['/jobs/sources', 'http://jobs-service:4004'],
    ['/opportunities/search', 'http://jobs-service:4004'],
    ['/api/jobs', 'http://jobs-service:4004'],
    ['/api/applications/package', 'http://tracker-service:4005'],
    ['/dashboard/summary', 'http://tracker-service:4005'],
    ['/contacts/find', 'http://outreach-service:4010'],
    ['/contacts/referrals', 'http://outreach-service:4010'],
    ['/api/intelligence/sources', 'http://career-intelligence-service:4009'],
    ['/api/intelligence/search', 'http://career-intelligence-service:4009'],
  ];
  for (const [p, want] of cases) assert.strictEqual(resolveUpstream(p, env2).upstream, want, p);
});

test('/api/skills is project-owned (not marketplace) and cuts over with PROJECT_SERVICE_URL', () => {
  // No project URL → still falls back to the monolith.
  assert.strictEqual(resolveUpstream('/api/skills/xp', ENV).upstream, ENV.MONOLITH_URL);
  // With both URLs set it must resolve to PROJECT, never marketplace.
  const env2 = { ...ENV, PROJECT_SERVICE_URL: 'http://project:4006', MARKETPLACE_SERVICE_URL: 'http://marketplace:4007' };
  const r = resolveUpstream('/api/skills/xp', env2);
  assert.strictEqual(r.upstream, 'http://project:4006');
  assert.strictEqual(r.rule.service, 'project');
});

test('Sprint B services cut over when their *_SERVICE_URL is set', () => {
  const env2 = {
    ...ENV,
    PROJECT_SERVICE_URL: 'http://project:4006',
    MARKETPLACE_SERVICE_URL: 'http://marketplace:4007',
    PATENT_SERVICE_URL: 'http://patent:4008',
    INTEGRATIONS_SERVICE_URL: 'http://integrations:4011',
    AI_ORCHESTRATOR_SERVICE_URL: 'http://ai:4016',
  };
  const cases = [
    ['/api/projects/submit', 'http://project:4006'],
    ['/api/project-builder/x', 'http://project:4006'],
    ['/api/project-intelligence/recommend', 'http://project:4006'],
    ['/api/workspace/generate', 'http://project:4006'],
    ['/api/architecture/generate', 'http://project:4006'],
    ['/api/creator/discover', 'http://project:4006'],
    ['/api/marketplace/listings', 'http://marketplace:4007'],
    ['/api/network/posts', 'http://marketplace:4007'],
    ['/api/recruiter/candidates', 'http://marketplace:4007'],
    ['/api/readiness', 'http://marketplace:4007'],
    ['/api/patent/assess', 'http://patent:4008'],
    ['/api/patents/ideas', 'http://patent:4008'],
    ['/api/problem-intelligence/discover', 'http://patent:4008'],
    ['/api/integrations/github/webhook', 'http://integrations:4011'],
    ['/ai/messages', 'http://ai:4016'],
  ];
  for (const [p, want] of cases) assert.strictEqual(resolveUpstream(p, env2).upstream, want, p);
});

/* Canonical service ports — single source of truth for this assertion.
   Matches docs/migration/ENVIRONMENT_VARIABLES.md, infra/k8s/base/config.yaml,
   infra/helm/career-autopilot/values.yaml and infra/docker-compose/local.yml. */
const CANONICAL_PORTS = {
  auth: 4001, profile: 4002, resume: 4003, jobs: 4004, tracker: 4005,
  project: 4006, marketplace: 4007, patent: 4008, careerIntelligence: 4009,
  outreach: 4010, integrations: 4011, billing: 4012, support: 4013,
  adminOps: 4014, notification: 4015, aiOrchestrator: 4016,
};

test('BFF URL map points to the canonical ports (every service: has a URL entry)', () => {
  for (const rule of ROUTE_RULES) {
    if (!rule.service) continue;
    // (1) every service: entry must have a URL-env mapping
    assert.ok(SERVICE_ENV[rule.service], `missing SERVICE_ENV for ${rule.service} (${rule.prefix})`);
    // (2) the BFF resolves to whatever canonical URL we configure for it
    const port = CANONICAL_PORTS[rule.service];
    if (!port) continue; // services without a canonical port here are not asserted
    const url = `http://${rule.service}-svc:${port}`;
    const env2 = { ...ENV, [SERVICE_ENV[rule.service]]: url };
    assert.strictEqual(resolveUpstream(rule.prefix, env2).upstream, url, rule.prefix);
  }
});

test('career-intelligence uses 4009 and outreach uses 4010', () => {
  assert.strictEqual(CANONICAL_PORTS.careerIntelligence, 4009);
  assert.strictEqual(CANONICAL_PORTS.outreach, 4010);
  const env2 = {
    ...ENV,
    CAREER_INTELLIGENCE_SERVICE_URL: `http://career-intelligence-service:${CANONICAL_PORTS.careerIntelligence}`,
    OUTREACH_SERVICE_URL: `http://outreach-service:${CANONICAL_PORTS.outreach}`,
  };
  assert.strictEqual(resolveUpstream('/api/intelligence/search', env2).upstream, 'http://career-intelligence-service:4009');
  assert.strictEqual(resolveUpstream('/contacts/find', env2).upstream, 'http://outreach-service:4010');
});

test('inspirations + roadmaps stay on the monolith even with CI URL set (not CI-owned)', () => {
  // career-intelligence-service implements ONLY /api/intelligence/*. These
  // inspirations/project-domain routes must never be routed to it (would 404).
  const env2 = { ...ENV, CAREER_INTELLIGENCE_SERVICE_URL: 'http://career-intelligence-service:4009' };
  assert.strictEqual(resolveUpstream('/api/inspirations', env2).upstream, ENV.MONOLITH_URL);
  assert.strictEqual(resolveUpstream('/api/inspirations/42/build', env2).upstream, ENV.MONOLITH_URL);
  assert.strictEqual(resolveUpstream('/api/roadmaps', env2).upstream, ENV.MONOLITH_URL);
});

test('no rule is left pending (every prefix is migrated or proxied)', () => {
  const pending = ROUTE_RULES.filter((r) => r.status === 'pending');
  assert.deepStrictEqual(pending, [], `unexpected pending rules: ${pending.map((r) => r.prefix).join(', ')}`);
});

test('every routed rule has a SERVICE_ENV entry and resolves with its URL set', () => {
  for (const rule of ROUTE_RULES) {
    if (!rule.service) continue; // pinned-to-monolith rules are fine
    assert.ok(SERVICE_ENV[rule.service], `missing SERVICE_ENV for ${rule.service} (${rule.prefix})`);
    const env2 = { ...ENV, [SERVICE_ENV[rule.service]]: `http://svc-${rule.service}:9` };
    assert.strictEqual(resolveUpstream(rule.prefix, env2).upstream, `http://svc-${rule.service}:9`, rule.prefix);
  }
});

test('FORCE_MONOLITH=1 is an instant global rollback', () => {
  const env2 = { ...ENV, FORCE_MONOLITH: '1' };
  assert.strictEqual(resolveUpstream('/auth/me', env2).upstream, ENV.MONOLITH_URL);
});

/* ---------------- live proxy behavior ---------------- */
function startStub(handler) {
  return new Promise((resolve) => {
    const s = http.createServer(handler);
    s.listen(0, () => resolve({ server: s, url: `http://127.0.0.1:${s.address().port}` }));
  });
}
function call(base, path, opts = {}, rawBody = null) {
  return new Promise((resolve, reject) => {
    const req = http.request(new URL(path, base), opts, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks) }));
    });
    req.on('error', reject);
    if (rawBody) req.write(rawBody);
    req.end();
  });
}

const cleanups = [];
after(() => cleanups.forEach((fn) => fn()));

test('proxy preserves raw body bytes, cookies, status and headers', async () => {
  let seen = null;
  const stub = await startStub((req, res) => {
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => {
      seen = { url: req.url, body: Buffer.concat(chunks), cookie: req.headers.cookie, rid: req.headers['x-request-id'], sig: req.headers['x-razorpay-signature'] };
      res.writeHead(207, { 'set-cookie': 'career_autopilot.sid=abc; HttpOnly', 'content-type': 'application/json' });
      res.end(JSON.stringify({ ok: true, echo: 'pong' }));
    });
  });
  cleanups.push(() => stub.server.close());

  const env = { MONOLITH_URL: 'http://127.0.0.1:1', BILLING_SERVICE_URL: stub.url, BFF_SERVE_STATIC: '0' };
  const oldEnv = {};
  for (const [k, v] of Object.entries(env)) { oldEnv[k] = process.env[k]; process.env[k] = v; }
  const bff = createServer(env);
  await new Promise((r) => bff.listen(0, r));
  cleanups.push(() => bff.close());
  cleanups.push(() => { for (const [k, v] of Object.entries(oldEnv)) { if (v === undefined) delete process.env[k]; else process.env[k] = v; } });
  const base = `http://127.0.0.1:${bff.address().port}`;

  const rawWebhook = Buffer.from('{"event":"payment.captured","payload":{"x":1}}');
  const res = await call(base, '/api/payments/webhook?src=test', {
    method: 'POST',
    headers: { 'content-type': 'application/json', cookie: 'ca_user=signed.value', 'x-razorpay-signature': 'sig123' },
  }, rawWebhook);

  assert.strictEqual(res.status, 207); // arbitrary upstream status preserved
  assert.match(res.headers['set-cookie'][0], /career_autopilot\.sid=abc/);
  assert.ok(res.headers['x-request-id']);
  assert.deepStrictEqual(JSON.parse(res.body.toString()), { ok: true, echo: 'pong' });
  assert.strictEqual(seen.url, '/api/payments/webhook?src=test'); // full path + query preserved
  assert.ok(seen.body.equals(rawWebhook), 'raw HMAC bytes must be untouched');
  assert.strictEqual(seen.cookie, 'ca_user=signed.value');
  assert.strictEqual(seen.sig, 'sig123');
  assert.ok(seen.rid, 'correlation id forwarded');
});

test('unreachable upstream returns structured 502 with requestId', async () => {
  const env = { MONOLITH_URL: 'http://127.0.0.1:1', BFF_SERVE_STATIC: '0' };
  const bff = createServer(env);
  await new Promise((r) => bff.listen(0, r));
  cleanups.push(() => bff.close());
  const base = `http://127.0.0.1:${bff.address().port}`;
  const res = await call(base, '/jobs/search?q=x', { method: 'GET' });
  assert.strictEqual(res.status, 502);
  const body = JSON.parse(res.body.toString());
  assert.strictEqual(body.error, 'upstream_unreachable');
  assert.ok(body.requestId);
});

test('gateway endpoints respond locally', async () => {
  const bff = createServer({ MONOLITH_URL: 'http://127.0.0.1:1' });
  await new Promise((r) => bff.listen(0, r));
  cleanups.push(() => bff.close());
  const base = `http://127.0.0.1:${bff.address().port}`;
  const health = await call(base, '/health');
  assert.strictEqual(health.status, 200);
  assert.strictEqual(JSON.parse(health.body).service, 'bff');
  const routes = await call(base, '/gateway/routes');
  assert.strictEqual(routes.status, 200);
  assert.ok(JSON.parse(routes.body).routes.length > 20);
});
