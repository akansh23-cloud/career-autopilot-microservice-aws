/* Contract tests for billing-service. No DB, Razorpay keys or network
   required. Run locally: pnpm --filter @career-autopilot/billing-service test */
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import crypto from 'node:crypto';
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

test('unauthenticated create-order returns legacy 401 shape', async () => {
  const server = await listen(buildApp());
  try {
    const r = await call(server, '/api/payments/create-order', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{"planId":"pro"}',
    });
    assert.equal(r.status, 401);
    assert.equal(JSON.parse(r.body).error, 'auth_required');
  } finally { server.close(); }
});

test('webhook without RAZORPAY_WEBHOOK_SECRET returns 503 webhook_not_configured', async () => {
  const prev = process.env.RAZORPAY_WEBHOOK_SECRET;
  delete process.env.RAZORPAY_WEBHOOK_SECRET;
  const server = await listen(buildApp());
  try {
    const r = await call(server, '/api/payments/webhook', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{"event":"payment.captured"}',
    });
    assert.equal(r.status, 503);
    assert.equal(JSON.parse(r.body).error, 'webhook_not_configured');
  } finally {
    server.close();
    if (prev !== undefined) process.env.RAZORPAY_WEBHOOK_SECRET = prev;
  }
});

test('webhook HMAC verifies over the exact raw bytes', async () => {
  const prev = process.env.RAZORPAY_WEBHOOK_SECRET;
  process.env.RAZORPAY_WEBHOOK_SECRET = 'whsec_test';
  const server = await listen(buildApp());
  try {
    // Non-canonical JSON (extra spaces) — only byte-exact HMAC passes.
    const raw = '{ "event": "payment.failed",  "payload": {} }';
    const sig = crypto.createHmac('sha256', 'whsec_test').update(Buffer.from(raw)).digest('hex');
    const ok = await call(server, '/api/payments/webhook', {
      method: 'POST', headers: { 'Content-Type': 'application/json', 'x-razorpay-signature': sig }, body: raw,
    });
    assert.equal(ok.status, 200);
    assert.equal(JSON.parse(ok.body).ok, true);

    const bad = await call(server, '/api/payments/webhook', {
      method: 'POST', headers: { 'Content-Type': 'application/json', 'x-razorpay-signature': 'deadbeef' }, body: raw,
    });
    assert.equal(bad.status, 400);
    assert.equal(JSON.parse(bad.body).error, 'invalid_signature');
  } finally {
    server.close();
    if (prev !== undefined) process.env.RAZORPAY_WEBHOOK_SECRET = prev; else delete process.env.RAZORPAY_WEBHOOK_SECRET;
  }
});

test('/healthz responds ok', async () => {
  const server = await listen(buildApp());
  try {
    const r = await call(server, '/healthz');
    assert.equal(r.status, 200);
  } finally { server.close(); }
});
