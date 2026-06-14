/* Contract tests for profile-service. No DB required. Run after pnpm install:
   pnpm --filter @career-autopilot/profile-service test */
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { buildApp } from '../../src/app.js';

function listen(app) { return new Promise((r) => { const s = app.listen(0, () => r(s)); }); }
function call(server, path, { method = 'GET', headers = {} } = {}) {
  const { port } = server.address();
  return new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port, path, method, headers }, (res) => {
      let body = '';
      res.on('data', (c) => { body += c; });
      res.on('end', () => resolve({ status: res.statusCode, body }));
    });
    req.on('error', reject);
    req.end();
  });
}

test('unauthenticated /profile/career returns the legacy 401 shape', async () => {
  const server = await listen(buildApp());
  try {
    const r = await call(server, '/profile/career');
    assert.equal(r.status, 401);
    const j = JSON.parse(r.body);
    assert.equal(j.error, 'auth_required');
    assert.equal(j.message, 'Please sign in to continue.');
  } finally { server.close(); }
});

test('unauthenticated /api/user/state returns the legacy 401 shape', async () => {
  const server = await listen(buildApp());
  try {
    const r = await call(server, '/api/user/state');
    assert.equal(r.status, 401);
    assert.equal(JSON.parse(r.body).error, 'auth_required');
  } finally { server.close(); }
});

test('/healthz responds ok', async () => {
  const server = await listen(buildApp());
  try {
    const r = await call(server, '/healthz');
    assert.equal(r.status, 200);
  } finally { server.close(); }
});
