/* Contract tests for support-service. No DB or AI key required. Run locally:
   pnpm --filter @career-autopilot/support-service test */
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
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: data }));
    });
    req.on('error', reject);
    if (body) req.write(body);
    req.end();
  });
}

test('GET /support/faqs returns quickActions, faqs, categories', async () => {
  const server = await listen(buildApp());
  try {
    const r = await call(server, '/support/faqs');
    assert.equal(r.status, 200);
    const j = JSON.parse(r.body);
    assert.ok(Array.isArray(j.quickActions) && j.quickActions.length > 0);
    assert.ok(Array.isArray(j.faqs) && j.faqs.length > 0);
    assert.ok(Array.isArray(j.categories) && j.categories.length > 0);
    assert.ok('id' in j.faqs[0] && 'q' in j.faqs[0] && 'a' in j.faqs[0] && 'category' in j.faqs[0]);
  } finally { server.close(); }
});

test('unauthenticated /support/tickets/my returns legacy 401 shape', async () => {
  const server = await listen(buildApp());
  try {
    const r = await call(server, '/support/tickets/my');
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
