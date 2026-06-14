/* Contract tests for career-intelligence-service. No DB, AI key or external
   provider keys required. /api/intelligence/sources is computed locally from
   config (no network), so the happy path is stable offline. A signed ca_user
   cookie authenticates the gated routes.
   Run: pnpm --filter @career-autopilot/career-intelligence-service test */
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
/* CSRF double-submit: ca_csrf cookie must equal the x-csrf-token header.
   Enforced by service-kit for authenticated, non-safe methods. */
const csrf = 'test-csrf-token';
const jhdr = () => ({ cookie: `${authCookie()}; ca_csrf=${csrf}`, 'x-csrf-token': csrf, 'content-type': 'application/json' });

test('GET /healthz responds ok', async () => {
  const server = await listen(buildApp());
  try { assert.equal((await call(server, '/healthz')).status, 200); } finally { server.close(); }
});

test('auth boundary: unauthenticated GET /api/intelligence/sources → 401 auth_required', async () => {
  const server = await listen(buildApp());
  try {
    const r = await call(server, '/api/intelligence/sources');
    assert.equal(r.status, 401);
    assert.equal(JSON.parse(r.body).error, 'auth_required');
  } finally { server.close(); }
});

test('happy path: authed GET /api/intelligence/sources → 200 with sources[]', async () => {
  const server = await listen(buildApp());
  try {
    const r = await call(server, '/api/intelligence/sources', { headers: { cookie: authCookie() } });
    assert.equal(r.status, 200);
    const j = JSON.parse(r.body);
    assert.equal(j.ok, true);
    assert.ok(Array.isArray(j.sources) && j.sources.length > 0);
    assert.ok('enabled' in j && 'maxSourcesPerQuery' in j);
  } finally { server.close(); }
});

test('validation/failure: authed POST /api/intelligence/search with too-short query → 400 invalid_request', async () => {
  const server = await listen(buildApp());
  try {
    const r = await call(server, '/api/intelligence/search', { method: 'POST', headers: jhdr(), body: JSON.stringify({ query: 'x' }) });
    assert.equal(r.status, 400);
    assert.equal(JSON.parse(r.body).error, 'invalid_request');
  } finally { server.close(); }
});

test('monolith-boundary 404: authed GET /api/intelligence/nope → 404 not_found JSON', async () => {
  const server = await listen(buildApp());
  try {
    const r = await call(server, '/api/intelligence/nope', { headers: { cookie: authCookie() } });
    assert.equal(r.status, 404);
    assert.equal(JSON.parse(r.body).error, 'not_found');
  } finally { server.close(); }
});
