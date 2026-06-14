#!/usr/bin/env node
/* ============================================================================
   Smoke test — run against a live BFF (default http://localhost:8080).
   Usage: node scripts/smoke/smoke.mjs [baseUrl]
          pnpm smoke

   Verifies the minimum flows end-to-end THROUGH the gateway, asserting the
   exact legacy status codes / shapes the frontend depends on. No test data is
   written; everything here is read-only or an expected-4xx probe, so it is
   safe to run against any environment.
   ============================================================================ */
import http from 'node:http';
import https from 'node:https';

const BASE = (process.argv[2] || process.env.SMOKE_BASE_URL || 'http://localhost:8080').replace(/\/$/, '');

function req(path, { method = 'GET', headers = {}, body } = {}) {
  const url = new URL(BASE + path);
  const mod = url.protocol === 'https:' ? https : http;
  return new Promise((resolve, reject) => {
    const r = mod.request(url, { method, headers }, (res) => {
      let data = '';
      res.on('data', (c) => { data += c; });
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: data }));
    });
    r.on('error', reject);
    r.setTimeout(15000, () => r.destroy(new Error('timeout')));
    if (body) r.write(body);
    r.end();
  });
}

const results = [];
async function check(name, fn) {
  try {
    await fn();
    results.push({ name, ok: true });
    console.log(`  ✔ ${name}`);
  } catch (e) {
    results.push({ name, ok: false, error: e.message });
    console.log(`  ✘ ${name} — ${e.message}`);
  }
}
const expect = (cond, msg) => { if (!cond) throw new Error(msg); };
const json = (r) => { try { return JSON.parse(r.body); } catch { throw new Error(`non-JSON response (status ${r.status})`); } };

console.log(`Smoke vs ${BASE}\n`);

/* --- Gateway itself --- */
await check('BFF /health answers', async () => {
  const r = await req('/gateway/routes'); // BFF-local, no upstream needed
  expect(r.status === 200, `status ${r.status}`);
  expect(Array.isArray(json(r).routes), 'missing routes');
});

/* --- Auth (auth-service when cut over, else monolith — same contract) --- */
await check('GET /auth/me → 200 {authenticated,user,providers}', async () => {
  const r = await req('/auth/me');
  expect(r.status === 200, `status ${r.status}`);
  const j = json(r);
  expect('authenticated' in j && 'user' in j && 'providers' in j, 'shape mismatch');
});
await check('GET /auth/config → 200 capability probe', async () => {
  const r = await req('/auth/config');
  expect(r.status === 200, `status ${r.status}`);
  const j = json(r);
  expect(j.oauth && j.auth, 'shape mismatch');
});
await check('GET /auth/status → 200 providers map', async () => {
  const r = await req('/auth/status');
  expect(r.status === 200, `status ${r.status}`);
  expect(json(r).providers, 'missing providers');
});

/* --- Protected routes return the legacy 401 (NOT a 5xx, NOT a redirect) --- */
for (const p of ['/profile/career', '/api/user/state', '/dashboard/summary', '/api/payments/subscription-status', '/support/tickets/my']) {
  await check(`unauthenticated ${p} → 401 auth_required`, async () => {
    const r = await req(p);
    expect(r.status === 401, `status ${r.status}`);
    expect(json(r).error === 'auth_required', 'wrong error shape');
  });
}

/* --- Support (support-service) --- */
await check('GET /support/faqs → 200 with faqs[]', async () => {
  const r = await req('/support/faqs');
  expect(r.status === 200, `status ${r.status}`);
  const j = json(r);
  expect(Array.isArray(j.faqs) && j.faqs.length > 0, 'no faqs');
});

/* --- Payments (billing-service) --- */
await check('POST /api/payments/webhook unsigned → 4xx/503 (never 2xx)', async () => {
  const r = await req('/api/payments/webhook', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{"event":"payment.captured"}',
  });
  expect(r.status >= 400, `status ${r.status} — unsigned webhook must not be accepted`);
});

/* --- Ops (admin-ops-service) --- */
await check('GET /api/health → 200 liveness shape', async () => {
  const r = await req('/api/health');
  expect(r.status === 200, `status ${r.status}`);
  const j = json(r);
  expect(j.ok === true && 'degraded' in j, 'shape mismatch');
});
await check('GET /api/ready → 200/503 readiness shape', async () => {
  const r = await req('/api/ready');
  expect([200, 503].includes(r.status), `status ${r.status}`);
  expect('db' in json(r), 'shape mismatch');
});

/* --- Monolith passthrough (a route that has NOT been extracted) --- */
await check('GET /jobs/sources via BFF default route → 200', async () => {
  const r = await req('/jobs/sources');
  expect(r.status === 200, `status ${r.status}`);
});
await check('GET /health (legacy) via BFF → 200', async () => {
  const r = await req('/health');
  expect(r.status === 200, `status ${r.status}`);
});

/* --- SPA serving --- */
await check('GET / serves the SPA (HTML)', async () => {
  const r = await req('/');
  expect(r.status === 200, `status ${r.status}`);
  expect(/<!doctype html|<html/i.test(r.body), 'not HTML');
});

const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} checks passed`);
if (failed.length) {
  console.log('FAILED:', failed.map((f) => f.name).join(' | '));
  process.exit(1);
}
