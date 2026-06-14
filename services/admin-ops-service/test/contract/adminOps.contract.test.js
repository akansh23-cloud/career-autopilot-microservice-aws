/* Contract tests for admin-ops-service. No DB required. Run locally:
   pnpm --filter @career-autopilot/admin-ops-service test */
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { buildApp } from '../../src/app.js';

function listen(app) { return new Promise((r) => { const s = app.listen(0, () => r(s)); }); }
function call(server, path, { method = 'GET', headers = {}, body } = {}) {
  const { port } = server.address();
  return new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port, path, method, headers }, (res) => {
      let data = '';
      res.on('data', (c) => { data += c; });
      res.on('end', () => resolve({ status: res.statusCode, body: data }));
    });
    req.on('error', reject);
    if (body) req.write(body);
    req.end();
  });
}

test('GET /api/health returns the legacy liveness shape (never touches DB)', async () => {
  const server = await listen(buildApp());
  try {
    const r = await call(server, '/api/health');
    assert.equal(r.status, 200);
    const j = JSON.parse(r.body);
    assert.equal(j.ok, true);
    assert.ok('db' in j && 'ai' in j && 'degraded' in j && 'time' in j);
  } finally { server.close(); }
});

test('GET /api/ready with DB off reports degraded local-first mode', async () => {
  const server = await listen(buildApp());
  try {
    const r = await call(server, '/api/ready');
    assert.equal(r.status, 200);
    const j = JSON.parse(r.body);
    assert.equal(j.ok, true);
    assert.equal(j.db, 'off');
    assert.equal(j.degraded, true);
  } finally { server.close(); }
});

test('unauthenticated /api/admin/users returns legacy 401 shape', async () => {
  const server = await listen(buildApp());
  try {
    const r = await call(server, '/api/admin/users');
    assert.equal(r.status, 401);
    assert.equal(JSON.parse(r.body).error, 'auth_required');
  } finally { server.close(); }
});

test('unauthenticated DELETE /api/account returns legacy 401 shape', async () => {
  const server = await listen(buildApp());
  try {
    const r = await call(server, '/api/account', { method: 'DELETE' });
    assert.equal(r.status, 401);
    assert.equal(JSON.parse(r.body).error, 'auth_required');
  } finally { server.close(); }
});
