/* Contract tests for resume-service. No DB or AI key required. A signed
   ca_user cookie authenticates happy-path probes. Deterministic scoring means
   the analyze happy-path is stable without any AI key (it falls back to
   deterministic feedback). Run: pnpm --filter @career-autopilot/resume-service test */
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { signValue } from '@career-autopilot/auth-sdk';
import { buildApp } from '../../src/app.js';

function listen(app) { return new Promise((r) => { const s = app.listen(0, () => r(s)); }); }
function call(server, path, { method = 'GET', headers = {}, body } = {}) {
  const { port } = server.address();
  return new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port, path, method, headers }, (res) => {
      let data = ''; res.on('data', (c) => { data += c; }); res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: data }));
    });
    req.on('error', reject);
    if (body) req.write(body);
    req.end();
  });
}
const authCookie = () => 'ca_user=' + signValue({ uid: 'test_user', name: 'Test', email: 'test@careerautopilot.local', provider: 'dev', exp: Date.now() + 3600_000 });
/* CSRF is a double-submit cookie: the ca_csrf cookie must equal the
   x-csrf-token header. service-kit enforces this for authenticated, non-safe
   (POST/PUT/PATCH/DELETE) requests, so every authed mutating call sends both. */
const csrf = 'test-csrf-token';
const jhdr = () => ({ cookie: `${authCookie()}; ca_csrf=${csrf}`, 'x-csrf-token': csrf, 'content-type': 'application/json' });

test('GET /healthz responds ok', async () => {
  const server = await listen(buildApp());
  try { assert.equal((await call(server, '/healthz')).status, 200); } finally { server.close(); }
});

test('auth boundary: unauthenticated POST /api/resume/analyze → 401 auth_required', async () => {
  const server = await listen(buildApp());
  try {
    const r = await call(server, '/api/resume/analyze', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ resumeText: 'x'.repeat(60) }) });
    assert.equal(r.status, 401);
    assert.equal(JSON.parse(r.body).error, 'auth_required');
  } finally { server.close(); }
});

test('happy path: authed deterministic analyze → 200 with numeric score out of 100', async () => {
  const server = await listen(buildApp());
  try {
    const resumeText = 'Software engineer with experience building React and Node.js services. Improved API latency by 40% and led a team of 4. Skilled in JavaScript, Python, SQL, Docker and AWS. Built CI/CD pipelines and automated testing.';
    const r = await call(server, '/api/resume/analyze', { method: 'POST', headers: jhdr(), body: JSON.stringify({ resumeText, targetRole: 'Software Engineer' }) });
    assert.equal(r.status, 200);
    const j = JSON.parse(r.body);
    assert.equal(typeof j.score, 'number');
    assert.ok(j.score >= 0 && j.score <= 100, 'score is out of 100');
    assert.equal(j.scoringVersion ? typeof j.scoringVersion : 'string', 'string');
    assert.ok('ats' in j && 'impact' in j && 'clarity' in j);
  } finally { server.close(); }
});

test('happy path (resumeOs group): authed ats-audit → 200 {ok,audit}', async () => {
  const server = await listen(buildApp());
  try {
    const r = await call(server, '/api/resume/ats-audit', { method: 'POST', headers: jhdr(), body: JSON.stringify({ text: 'Experience\nSkills\nEducation\nProjects' }) });
    assert.equal(r.status, 200);
    const j = JSON.parse(r.body);
    assert.equal(j.ok, true);
    assert.ok(j.audit);
  } finally { server.close(); }
});

test('validation/failure: authed analyze with too-short resume → 400 resume_too_short', async () => {
  const server = await listen(buildApp());
  try {
    const r = await call(server, '/api/resume/analyze', { method: 'POST', headers: jhdr(), body: JSON.stringify({ resumeText: 'short' }) });
    assert.equal(r.status, 400);
    assert.equal(JSON.parse(r.body).error, 'resume_too_short');
  } finally { server.close(); }
});

test('monolith-boundary 404: authed GET /api/resume/nope → 404 not_found JSON', async () => {
  const server = await listen(buildApp());
  try {
    const r = await call(server, '/api/resume/nope', { headers: { cookie: authCookie() } });
    assert.equal(r.status, 404);
    assert.equal(JSON.parse(r.body).error, 'not_found');
  } finally { server.close(); }
});
