/* Contract tests for ai-orchestrator-service. No AI keys required: with no
   provider configured the gateway degrades deterministically (data:null) and
   the /ai/messages proxy returns the monolith's 400 "key not set" shape.
   Run locally: pnpm --filter @career-autopilot/ai-orchestrator-service test */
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
const JSON_H = { 'Content-Type': 'application/json' };

test('/healthz responds ok', async () => {
  const server = await listen(buildApp());
  try { assert.equal((await call(server, '/healthz')).status, 200); } finally { server.close(); }
});

test('/internal/ai/health reports provider chain (no keys → fallback)', async () => {
  const prev = process.env.ANTHROPIC_API_KEY; delete process.env.ANTHROPIC_API_KEY;
  const prevO = process.env.OPENAI_API_KEY; delete process.env.OPENAI_API_KEY;
  const prevG = process.env.GEMINI_API_KEY; delete process.env.GEMINI_API_KEY;
  const server = await listen(buildApp());
  try {
    const r = await call(server, '/internal/ai/health');
    assert.equal(r.status, 200);
    const j = JSON.parse(r.body);
    assert.equal(j.ok, true);
    assert.equal(j.activeProvider, 'fallback');
    assert.deepEqual(j.chain, []);
  } finally {
    server.close();
    if (prev !== undefined) process.env.ANTHROPIC_API_KEY = prev;
    if (prevO !== undefined) process.env.OPENAI_API_KEY = prevO;
    if (prevG !== undefined) process.env.GEMINI_API_KEY = prevG;
  }
});

test('/ai/messages without ANTHROPIC_API_KEY returns monolith 400 shape', async () => {
  const prev = process.env.ANTHROPIC_API_KEY; delete process.env.ANTHROPIC_API_KEY;
  const server = await listen(buildApp());
  try {
    const r = await call(server, '/ai/messages', {
      method: 'POST', headers: JSON_H, body: JSON.stringify({ messages: [{ role: 'user', content: 'hi' }] }),
    });
    assert.equal(r.status, 400);
    assert.match(JSON.parse(r.body).error.message, /ANTHROPIC_API_KEY/);
  } finally {
    server.close();
    if (prev !== undefined) process.env.ANTHROPIC_API_KEY = prev;
  }
});

test('/ai/messages with empty body fails validation (400)', async () => {
  const server = await listen(buildApp());
  try {
    const r = await call(server, '/ai/messages', { method: 'POST', headers: JSON_H, body: '{}' });
    assert.equal(r.status, 400);
  } finally { server.close(); }
});

test('/internal/ai/json degrades deterministically when no provider configured', async () => {
  const prev = process.env.ANTHROPIC_API_KEY; delete process.env.ANTHROPIC_API_KEY;
  const prevO = process.env.OPENAI_API_KEY; delete process.env.OPENAI_API_KEY;
  const prevG = process.env.GEMINI_API_KEY; delete process.env.GEMINI_API_KEY;
  const server = await listen(buildApp());
  try {
    const r = await call(server, '/internal/ai/json', {
      method: 'POST', headers: JSON_H, body: JSON.stringify({ user: 'Summarize: hello world' }),
    });
    assert.equal(r.status, 200);
    const j = JSON.parse(r.body);
    assert.equal(j.degraded, true);
    assert.equal(j.provider, 'fallback');
    assert.equal(j.data, null);
  } finally {
    server.close();
    if (prev !== undefined) process.env.ANTHROPIC_API_KEY = prev;
    if (prevO !== undefined) process.env.OPENAI_API_KEY = prevO;
    if (prevG !== undefined) process.env.GEMINI_API_KEY = prevG;
  }
});

test('/internal/ai/json with missing user returns 400 invalid_request', async () => {
  const server = await listen(buildApp());
  try {
    const r = await call(server, '/internal/ai/json', { method: 'POST', headers: JSON_H, body: JSON.stringify({ system: 'x' }) });
    assert.equal(r.status, 400);
    assert.equal(JSON.parse(r.body).error, 'invalid_request');
  } finally { server.close(); }
});

test('/internal/ai/complete degrades to empty text when no provider configured', async () => {
  const prev = process.env.ANTHROPIC_API_KEY; delete process.env.ANTHROPIC_API_KEY;
  const server = await listen(buildApp());
  try {
    const r = await call(server, '/internal/ai/complete', {
      method: 'POST', headers: JSON_H, body: JSON.stringify({ user: 'Say hi' }),
    });
    assert.equal(r.status, 200);
    const j = JSON.parse(r.body);
    assert.equal(j.degraded, true);
    assert.equal(j.text, '');
  } finally {
    server.close();
    if (prev !== undefined) process.env.ANTHROPIC_API_KEY = prev;
  }
});
