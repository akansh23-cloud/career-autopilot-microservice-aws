/* Contract tests for marketplace-service. No DB required (DB helpers degrade to
   safe defaults; scoring is deterministic). Run locally:
   pnpm --filter @career-autopilot/marketplace-service test */
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { buildApp } from '../../src/app.js';
import { signValue } from '@career-autopilot/auth-sdk';

function listen(app) { return new Promise((r) => { const s = app.listen(0, () => r(s)); }); }
function call(server, path, { method = 'GET', headers = {}, body } = {}) {
  const { port } = server.address();
  return new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port, path, method, headers }, (res) => {
      let data = '';
      res.on('data', (c) => { data += c; });
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: data }));
    });
    req.on('error', reject);
    if (body) req.write(body);
    req.end();
  });
}
function authCookie() {
  return 'ca_user=' + encodeURIComponent(signValue({
    uid: 'test_user_1', name: 'Test', email: 'test@careerautopilot.local',
    picture: null, provider: 'dev', exp: Date.now() + 3600_000,
  }));
}
function authMutationHeaders() {
  const csrf = 'testcsrftoken';
  return { 'Content-Type': 'application/json', Cookie: `${authCookie()}; ca_csrf=${csrf}`, 'X-CSRF-Token': csrf };
}

test('/healthz responds ok', async () => {
  const server = await listen(buildApp());
  try { assert.equal((await call(server, '/healthz')).status, 200); } finally { server.close(); }
});

test('unauthenticated /api/marketplace/listings returns 401', async () => {
  const server = await listen(buildApp());
  try {
    const r = await call(server, '/api/marketplace/listings');
    assert.equal(r.status, 401);
    assert.equal(JSON.parse(r.body).error, 'auth_required');
  } finally { server.close(); }
});

test('authenticated GET /api/marketplace/listings happy path (no DB → empty)', async () => {
  const server = await listen(buildApp());
  try {
    const r = await call(server, '/api/marketplace/listings', { headers: { Cookie: authCookie() } });
    assert.equal(r.status, 200);
    const j = JSON.parse(r.body);
    assert.equal(j.ok, true);
    assert.ok(Array.isArray(j.listings));
  } finally { server.close(); }
});

test('authenticated GET /api/readiness returns deterministic readiness + categories', async () => {
  const server = await listen(buildApp());
  try {
    const r = await call(server, '/api/readiness', { headers: { Cookie: authCookie() } });
    assert.equal(r.status, 200);
    const j = JSON.parse(r.body);
    assert.equal(j.ok, true);
    assert.ok(j.readiness && Array.isArray(j.categories));
  } finally { server.close(); }
});

test('authenticated POST /api/marketplace/listings with missing title returns 400', async () => {
  const server = await listen(buildApp());
  try {
    const r = await call(server, '/api/marketplace/listings', {
      method: 'POST', headers: authMutationHeaders(), body: JSON.stringify({ summary: 'no title here' }),
    });
    assert.equal(r.status, 400);
  } finally { server.close(); }
});

test('/api/skills is NOT served by marketplace-service (project-owned)', async () => {
  // marketplace must not implement /api/skills/*; it should 404 here.
  const server = await listen(buildApp());
  try {
    const r = await call(server, '/api/skills/xp', { headers: { Cookie: authCookie() } });
    assert.equal(r.status, 404);
  } finally { server.close(); }
});

test('unknown route falls through to 404 (monolith boundary)', async () => {
  const server = await listen(buildApp());
  try { assert.equal((await call(server, '/api/marketplace/nope')).status, 404); } finally { server.close(); }
});
