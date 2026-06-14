/* Contract tests for project-service. No DB or AI key required (DB helpers
   degrade to safe empty defaults; AI generation falls back to deterministic
   templates). Run locally: pnpm --filter @career-autopilot/project-service test */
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
/* Forge the monolith-compatible signed identity cookie (no DB needed). */
function authCookie() {
  return 'ca_user=' + encodeURIComponent(signValue({
    uid: 'test_user_1', name: 'Test', email: 'test@careerautopilot.local',
    picture: null, provider: 'dev', exp: Date.now() + 3600_000,
  }));
}
/* Authenticated + CSRF double-submit headers for state-changing requests. */
function authMutationHeaders() {
  const csrf = 'testcsrftoken';
  return {
    'Content-Type': 'application/json',
    Cookie: `${authCookie()}; ca_csrf=${csrf}`,
    'X-CSRF-Token': csrf,
  };
}

test('/healthz responds ok', async () => {
  const server = await listen(buildApp());
  try {
    const r = await call(server, '/healthz');
    assert.equal(r.status, 200);
  } finally { server.close(); }
});

test('unauthenticated /api/projects/submit returns legacy 401 shape', async () => {
  const server = await listen(buildApp());
  try {
    const r = await call(server, '/api/projects/submit', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{"title":"x"}',
    });
    assert.equal(r.status, 401);
    assert.equal(JSON.parse(r.body).error, 'auth_required');
  } finally { server.close(); }
});

test('authenticated GET /api/skills/xp happy path (no DB → zeros)', async () => {
  const server = await listen(buildApp());
  try {
    const r = await call(server, '/api/skills/xp', { headers: { Cookie: authCookie() } });
    assert.equal(r.status, 200);
    const j = JSON.parse(r.body);
    assert.equal(j.ok, true);
    assert.equal(j.db, false);
    assert.equal(j.totalVerifiedXp, 0);
    assert.ok(Array.isArray(j.skills));
  } finally { server.close(); }
});

test('authenticated GET /api/projects/submissions happy path', async () => {
  const server = await listen(buildApp());
  try {
    const r = await call(server, '/api/projects/submissions', { headers: { Cookie: authCookie() } });
    assert.equal(r.status, 200);
    const j = JSON.parse(r.body);
    assert.equal(j.ok, true);
    assert.ok(Array.isArray(j.submissions));
  } finally { server.close(); }
});

test('authenticated POST /api/architecture/generate returns deterministic architecture', async () => {
  const server = await listen(buildApp());
  try {
    const r = await call(server, '/api/architecture/generate', {
      method: 'POST', headers: authMutationHeaders(),
      body: JSON.stringify({ title: 'Realtime Chat', techStack: ['React', 'Node.js'], level: 'production' }),
    });
    assert.equal(r.status, 200);
    const j = JSON.parse(r.body);
    assert.equal(j.ok, true);
    assert.ok(j.architecture && j.architecture.maturityScore);
  } finally { server.close(); }
});

test('authenticated POST /api/projects/submit with missing title returns 400 validation error', async () => {
  const server = await listen(buildApp());
  try {
    const r = await call(server, '/api/projects/submit', {
      method: 'POST', headers: authMutationHeaders(), body: JSON.stringify({ description: 'no title' }),
    });
    assert.equal(r.status, 400);
  } finally { server.close(); }
});

test('unknown route falls through to 404 (monolith boundary)', async () => {
  const server = await listen(buildApp());
  try {
    const r = await call(server, '/api/this-route-does-not-exist');
    assert.equal(r.status, 404);
  } finally { server.close(); }
});
