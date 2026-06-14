/* Contract tests for notification-service. No DB required: the health route
   reports degraded mode and the idempotency guard delivers best-effort without
   a store. Run locally: pnpm --filter @career-autopilot/notification-service test */
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { buildApp } from '../../src/app.js';
import { buildNotificationHandlers, HANDLED_EVENTS, withIdempotency } from '../../src/domain/index.js';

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

test('/healthz responds ok', async () => {
  const server = await listen(buildApp());
  try { assert.equal((await call(server, '/healthz')).status, 200); } finally { server.close(); }
});

test('/internal/notifications/health reports handled events + degraded (no DB)', async () => {
  const server = await listen(buildApp());
  try {
    const r = await call(server, '/internal/notifications/health');
    assert.equal(r.status, 200);
    const j = JSON.parse(r.body);
    assert.equal(j.ok, true);
    assert.equal(j.dbEnabled, false);
    assert.deepEqual(j.handledEvents, HANDLED_EVENTS);
    assert.equal(j.collections.deliveries, 'notification_deliveries');
  } finally { server.close(); }
});

test('/internal/notifications/dead-letter returns a list', async () => {
  const server = await listen(buildApp());
  try {
    const r = await call(server, '/internal/notifications/dead-letter');
    assert.equal(r.status, 200);
    assert.ok(Array.isArray(JSON.parse(r.body).deadLetter));
  } finally { server.close(); }
});

test('internal guard enforces x-internal-token when configured', async () => {
  const prev = process.env.INTERNAL_API_TOKEN;
  process.env.INTERNAL_API_TOKEN = 'secret-123';
  const server = await listen(buildApp());
  try {
    const denied = await call(server, '/internal/notifications/health');
    assert.equal(denied.status, 401);
    const allowed = await call(server, '/internal/notifications/health', { headers: { 'x-internal-token': 'secret-123' } });
    assert.equal(allowed.status, 200);
  } finally {
    server.close();
    if (prev !== undefined) process.env.INTERNAL_API_TOKEN = prev; else delete process.env.INTERNAL_API_TOKEN;
  }
});

test('no fabricated product routes (unknown route → 404)', async () => {
  const server = await listen(buildApp());
  try { assert.equal((await call(server, '/api/notifications')).status, 404); } finally { server.close(); }
});

test('shared handlers cover every handled event and deliver best-effort without DB', async () => {
  const handlers = buildNotificationHandlers();
  for (const name of HANDLED_EVENTS) assert.equal(typeof handlers[name], 'function');
  // With no DB, the guard delivers best-effort and must resolve (no throw).
  await handlers.UserRegistered({ eventId: 'evt_test_1', email: 'a@b.com', provider: 'google' });
});

test('withIdempotency runs delivery once and reports noStore without DB', async () => {
  let calls = 0;
  const res = await withIdempotency({ worker: 'notification-worker', eventId: 'evt_x', eventName: 'UserRegistered' }, async () => { calls += 1; });
  assert.equal(calls, 1);
  assert.equal(res.delivered, true);
  assert.equal(res.noStore, true);
});
