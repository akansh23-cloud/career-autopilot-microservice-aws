/* Contract tests for outreach-service. No DB or provider keys required: with
   no keys configured the engine returns compliant fallbacks, so happy paths
   are stable offline. A signed ca_user cookie authenticates the gated routes.
   Run: pnpm --filter @career-autopilot/outreach-service test */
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

test('auth boundary: unauthenticated GET /contacts/providers → 401 auth_required', async () => {
  const server = await listen(buildApp());
  try {
    const r = await call(server, '/contacts/providers');
    assert.equal(r.status, 401);
    assert.equal(JSON.parse(r.body).error, 'auth_required');
  } finally { server.close(); }
});

test('happy path: authed GET /contacts/providers → 200 with providersConfigured', async () => {
  const server = await listen(buildApp());
  try {
    const r = await call(server, '/contacts/providers', { headers: { cookie: authCookie() } });
    assert.equal(r.status, 200);
    const j = JSON.parse(r.body);
    assert.ok('providersConfigured' in j && 'time' in j);
  } finally { server.close(); }
});

test('happy path: authed POST /contacts/find returns compliant fallbacks offline', async () => {
  const server = await listen(buildApp());
  try {
    const r = await call(server, '/contacts/find', { method: 'POST', headers: jhdr(), body: JSON.stringify({ company: 'Acme', domain: 'acme.com', title: 'engineering manager' }) });
    assert.equal(r.status, 200);
    const j = JSON.parse(r.body);
    assert.equal(j.ok, true);
    assert.ok(Array.isArray(j.contacts) && j.contacts.length > 0, 'fallbacks present even with no keys');
    assert.equal(j.usedFallback, true);
  } finally { server.close(); }
});

test('monolith-boundary 404: authed GET /contacts/nope → 404 not_found JSON', async () => {
  const server = await listen(buildApp());
  try {
    const r = await call(server, '/contacts/nope', { headers: { cookie: authCookie() } });
    assert.equal(r.status, 404);
    assert.equal(JSON.parse(r.body).error, 'not_found');
  } finally { server.close(); }
});
