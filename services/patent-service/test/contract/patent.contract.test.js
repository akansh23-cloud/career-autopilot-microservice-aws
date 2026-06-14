/* Contract tests for patent-service. No DB or AI key required (DB helpers
   degrade to safe defaults; idea generation falls back to the deterministic
   engine). Run locally: pnpm --filter @career-autopilot/patent-service test */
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

test('unauthenticated /api/patents/ideas returns legacy 401 shape', async () => {
  const server = await listen(buildApp());
  try {
    const r = await call(server, '/api/patents/ideas');
    assert.equal(r.status, 401);
    assert.equal(JSON.parse(r.body).error, 'auth_required');
  } finally { server.close(); }
});

test('authenticated GET /api/patents/ideas happy path (no DB → empty)', async () => {
  const server = await listen(buildApp());
  try {
    const r = await call(server, '/api/patents/ideas', { headers: { Cookie: authCookie() } });
    assert.equal(r.status, 200);
    const j = JSON.parse(r.body);
    assert.equal(j.ok, true);
    assert.ok(Array.isArray(j.ideas));
  } finally { server.close(); }
});

test('authenticated GET /api/patents/dashboard happy path', async () => {
  const server = await listen(buildApp());
  try {
    const r = await call(server, '/api/patents/dashboard', { headers: { Cookie: authCookie() } });
    assert.equal(r.status, 200);
    assert.equal(JSON.parse(r.body).ok, true);
  } finally { server.close(); }
});

test('authenticated POST /api/patents/ideas/generate returns deterministic ideas', async () => {
  const server = await listen(buildApp());
  try {
    const r = await call(server, '/api/patents/ideas/generate', {
      method: 'POST', headers: authMutationHeaders(),
      body: JSON.stringify({ domain: 'healthcare', problem: 'manual triage is slow', count: 3, useAI: false }),
    });
    assert.equal(r.status, 200);
    const j = JSON.parse(r.body);
    assert.ok(Array.isArray(j.ideas) && j.ideas.length >= 1);
    assert.equal(j.source, 'deterministic');
  } finally { server.close(); }
});

test('authenticated POST feedback with missing feedbackType returns 400', async () => {
  const server = await listen(buildApp());
  try {
    const r = await call(server, '/api/patents/ideas/abc123/feedback', {
      method: 'POST', headers: authMutationHeaders(), body: JSON.stringify({ notes: 'no type' }),
    });
    assert.equal(r.status, 400);
  } finally { server.close(); }
});

test('unknown route falls through to 404 (monolith boundary)', async () => {
  const server = await listen(buildApp());
  try { assert.equal((await call(server, '/api/patents/nope-route')).status, 404); } finally { server.close(); }
});
