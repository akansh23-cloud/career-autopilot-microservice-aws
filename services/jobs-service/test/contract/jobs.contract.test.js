/* Contract tests for jobs-service. No DB, no external API keys required.
   A signed ca_user cookie (same HMAC scheme as the monolith) authenticates
   the happy-path probes that sit behind the /jobs and /opportunities gates.
   Run locally after pnpm install: pnpm --filter @career-autopilot/jobs-service test */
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

test('auth boundary: unauthenticated /jobs/search → 401 auth_required', async () => {
  const server = await listen(buildApp());
  try {
    const r = await call(server, '/jobs/search?role=developer');
    assert.equal(r.status, 401);
    assert.equal(JSON.parse(r.body).error, 'auth_required');
  } finally { server.close(); }
});

test('happy path (jobs group): authed GET /jobs/sources → 200 with sources[]', async () => {
  const server = await listen(buildApp());
  try {
    const r = await call(server, '/jobs/sources', { headers: { cookie: authCookie() } });
    assert.equal(r.status, 200);
    const j = JSON.parse(r.body);
    assert.ok(Array.isArray(j.sources) && j.sources.length > 0);
    assert.ok(Array.isArray(j.activeSources));
    assert.equal(j.aiJobGeneration, false);
  } finally { server.close(); }
});

test('happy path (opportunities group): authed GET /opportunities/providers → 200', async () => {
  const server = await listen(buildApp());
  try {
    const r = await call(server, '/opportunities/providers', { headers: { cookie: authCookie() } });
    assert.equal(r.status, 200);
    const j = JSON.parse(r.body);
    assert.equal(j.ok, true);
    assert.ok(j.providers && Array.isArray(j.types) && Array.isArray(j.modes) && Array.isArray(j.difficulty));
  } finally { server.close(); }
});

test('validation/failure: authed POST /jobs/verify with no url → 400', async () => {
  const server = await listen(buildApp());
  try {
    const r = await call(server, '/jobs/verify', { method: 'POST', headers: jhdr(), body: '{}' });
    assert.equal(r.status, 400);
    assert.ok(JSON.parse(r.body).error);
  } finally { server.close(); }
});

test('monolith-boundary 404: authed GET /jobs/does-not-exist → 404 not_found JSON', async () => {
  const server = await listen(buildApp());
  try {
    const r = await call(server, '/jobs/does-not-exist', { headers: { cookie: authCookie() } });
    assert.equal(r.status, 404);
    assert.equal(JSON.parse(r.body).error, 'not_found');
  } finally { server.close(); }
});
