/* Contract tests for auth-service public shapes. These tests do NOT require
   MongoDB or OAuth credentials — they assert the unauthenticated contract
   the frontend depends on. Requires `pnpm install` (express). Run locally:
   pnpm --filter @career-autopilot/auth-service test */
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { buildApp } from '../../src/app.js';

function listen(app) {
  return new Promise((resolve) => {
    const server = app.listen(0, () => resolve(server));
  });
}
function get(server, path, { method = 'GET', headers = {} } = {}) {
  const { port } = server.address();
  return new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port, path, method, headers }, (res) => {
      let body = '';
      res.on('data', (c) => { body += c; });
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body }));
    });
    req.on('error', reject);
    req.end();
  });
}

test('GET /auth/me never 500s and returns the legacy shape', async () => {
  const server = await listen(buildApp());
  try {
    const r = await get(server, '/auth/me');
    assert.equal(r.status, 200);
    const j = JSON.parse(r.body);
    assert.equal(j.authenticated, false);
    assert.equal(j.user, null);
    assert.ok(j.providers && 'google' in j.providers && 'dev' in j.providers);
  } finally { server.close(); }
});

test('GET /auth/config exposes the legacy capability-probe shape', async () => {
  const server = await listen(buildApp());
  try {
    const r = await get(server, '/auth/config');
    assert.equal(r.status, 200);
    const j = JSON.parse(r.body);
    assert.ok(j.oauth && 'linkedin' in j.oauth && 'indeed' in j.oauth);
    assert.ok(j.auth && 'google' in j.auth && 'dev' in j.auth);
  } finally { server.close(); }
});

test('GET /auth/status lists both connector providers', async () => {
  const server = await listen(buildApp());
  try {
    const r = await get(server, '/auth/status');
    assert.equal(r.status, 200);
    const j = JSON.parse(r.body);
    assert.ok(j.providers && 'linkedin' in j.providers && 'indeed' in j.providers);
    assert.equal(j.providers.linkedin.connected, false);
  } finally { server.close(); }
});

test('GET /healthz responds ok', async () => {
  const server = await listen(buildApp());
  try {
    const r = await get(server, '/healthz');
    assert.equal(r.status, 200);
  } finally { server.close(); }
});
