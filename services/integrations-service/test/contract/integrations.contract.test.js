/* Contract tests for integrations-service. No DB or GitHub credentials
   required. The webhook tests prove the raw-body HMAC path is intact.
   Run locally: pnpm --filter @career-autopilot/integrations-service test */
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import crypto from 'node:crypto';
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

test('/healthz responds ok', async () => {
  const server = await listen(buildApp());
  try { assert.equal((await call(server, '/healthz')).status, 200); } finally { server.close(); }
});

test('unauthenticated /api/integrations/github/status returns 401', async () => {
  const server = await listen(buildApp());
  try {
    const r = await call(server, '/api/integrations/github/status');
    assert.equal(r.status, 401);
    assert.equal(JSON.parse(r.body).error, 'auth_required');
  } finally { server.close(); }
});

test('authenticated GET /api/integrations/github/config returns capability flags', async () => {
  const server = await listen(buildApp());
  try {
    const r = await call(server, '/api/integrations/github/config', { headers: { Cookie: authCookie() } });
    assert.equal(r.status, 200);
    const j = JSON.parse(r.body);
    assert.equal(j.ok, true);
    assert.equal(typeof j.oauthEnabled, 'boolean');
    assert.equal(typeof j.appEnabled, 'boolean');
  } finally { server.close(); }
});

test('authenticated GET /api/integrations/github/status happy path (no DB)', async () => {
  const server = await listen(buildApp());
  try {
    const r = await call(server, '/api/integrations/github/status', { headers: { Cookie: authCookie() } });
    assert.equal(r.status, 200);
    assert.equal(JSON.parse(r.body).ok, true);
  } finally { server.close(); }
});

test('webhook without GITHUB_APP_WEBHOOK_SECRET is ignored (200)', async () => {
  const prev = process.env.GITHUB_APP_WEBHOOK_SECRET;
  delete process.env.GITHUB_APP_WEBHOOK_SECRET;
  const server = await listen(buildApp());
  try {
    const r = await call(server, '/api/integrations/github/webhook', {
      method: 'POST', headers: { 'Content-Type': 'application/json', 'X-GitHub-Event': 'ping' }, body: '{}',
    });
    assert.equal(r.status, 200);
    assert.equal(JSON.parse(r.body).ignored, 'webhook_not_configured');
  } finally {
    server.close();
    if (prev !== undefined) process.env.GITHUB_APP_WEBHOOK_SECRET = prev;
  }
});

test('webhook HMAC verifies over the exact raw bytes', async () => {
  const prev = process.env.GITHUB_APP_WEBHOOK_SECRET;
  process.env.GITHUB_APP_WEBHOOK_SECRET = 'whsec_gh_test';
  const server = await listen(buildApp());
  try {
    const raw = '{ "action": "ping",  "installation": {} }'; // non-canonical spacing
    const sig = 'sha256=' + crypto.createHmac('sha256', 'whsec_gh_test').update(Buffer.from(raw)).digest('hex');
    const ok = await call(server, '/api/integrations/github/webhook', {
      method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Hub-Signature-256': sig, 'X-GitHub-Event': 'installation' }, body: raw,
    });
    assert.equal(ok.status, 200);
    assert.equal(JSON.parse(ok.body).ok, true);

    const bad = await call(server, '/api/integrations/github/webhook', {
      method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Hub-Signature-256': 'sha256=deadbeef', 'X-GitHub-Event': 'installation' }, body: raw,
    });
    assert.equal(bad.status, 401);
    assert.equal(JSON.parse(bad.body).error, 'invalid_signature');
  } finally {
    server.close();
    if (prev !== undefined) process.env.GITHUB_APP_WEBHOOK_SECRET = prev; else delete process.env.GITHUB_APP_WEBHOOK_SECRET;
  }
});

test('unknown route falls through to 404 (monolith boundary)', async () => {
  const server = await listen(buildApp());
  try { assert.equal((await call(server, '/api/integrations/nope')).status, 404); } finally { server.close(); }
});
