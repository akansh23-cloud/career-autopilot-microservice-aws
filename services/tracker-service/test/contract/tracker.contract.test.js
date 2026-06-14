/* Contract tests for tracker-service. No DB or AI key required. A signed
   ca_user cookie authenticates the gated routes. A dev-provider user exercises
   the demo dashboard path; the package generator is deterministic offline.
   Run: pnpm --filter @career-autopilot/tracker-service test */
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
const devCookie = () => 'ca_user=' + signValue({ uid: 'dev_user', name: 'Demo', email: 'demo@careerautopilot.local', provider: 'dev', exp: Date.now() + 3600_000 });
/* CSRF double-submit: ca_csrf cookie must equal the x-csrf-token header.
   Enforced by service-kit for authenticated, non-safe methods. */
const csrf = 'test-csrf-token';
const jhdr = () => ({ cookie: `${devCookie()}; ca_csrf=${csrf}`, 'x-csrf-token': csrf, 'content-type': 'application/json' });

test('GET /healthz responds ok', async () => {
  const server = await listen(buildApp());
  try { assert.equal((await call(server, '/healthz')).status, 200); } finally { server.close(); }
});

test('auth boundary: unauthenticated GET /dashboard/summary → 401 auth_required', async () => {
  const server = await listen(buildApp());
  try {
    const r = await call(server, '/dashboard/summary');
    assert.equal(r.status, 401);
    assert.equal(JSON.parse(r.body).error, 'auth_required');
  } finally { server.close(); }
});

test('happy path (dashboard): dev user → 200 with funnel + flagged demo data', async () => {
  const server = await listen(buildApp());
  try {
    const r = await call(server, '/dashboard/summary', { headers: { cookie: devCookie() } });
    assert.equal(r.status, 200);
    const j = JSON.parse(r.body);
    assert.equal(j.ok, true);
    assert.ok(j.summary && j.summary.funnel && 'saved' in j.summary.funnel && 'applied' in j.summary.funnel);
  } finally { server.close(); }
});

test('happy path (package): authed deterministic package → 200 ok:true', async () => {
  const server = await listen(buildApp());
  try {
    const body = JSON.stringify({
      resumeText: 'Software engineer skilled in React, Node.js, SQL and AWS. Built CI/CD pipelines and reduced latency 40%.',
      jobDescription: 'Hiring a backend engineer with Node.js, PostgreSQL and AWS experience to build scalable APIs.',
      applicantName: 'Test User', targetRole: 'Backend Engineer',
    });
    const r = await call(server, '/api/applications/package', { method: 'POST', headers: jhdr(), body });
    assert.equal(r.status, 200);
    const j = JSON.parse(r.body);
    assert.equal(j.ok, true);
    assert.ok(j.package && j.package.documents);
  } finally { server.close(); }
});

test('validation/failure: authed package with empty body → 400', async () => {
  const server = await listen(buildApp());
  try {
    const r = await call(server, '/api/applications/package', { method: 'POST', headers: jhdr(), body: '{}' });
    assert.equal(r.status, 400);
  } finally { server.close(); }
});

test('monolith-boundary 404: authed GET /dashboard/nope → 404 not_found JSON', async () => {
  const server = await listen(buildApp());
  try {
    const r = await call(server, '/dashboard/nope', { headers: { cookie: devCookie() } });
    assert.equal(r.status, 404);
    assert.equal(JSON.parse(r.body).error, 'not_found');
  } finally { server.close(); }
});
