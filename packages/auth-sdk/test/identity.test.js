import { test } from 'node:test';
import assert from 'node:assert';
import { signValue, verifyValue, currentUser, requireAuth } from '../src/identity.js';

test('signValue/verifyValue round-trips and rejects tampering', () => {
  const v = signValue({ uid: 'u1', name: 'A', exp: Date.now() + 60000 });
  const out = verifyValue(v);
  assert.strictEqual(out.uid, 'u1');
  assert.strictEqual(verifyValue(v.slice(0, -2) + 'xx'), null);
  assert.strictEqual(verifyValue('garbage'), null);
});

test('verifyValue rejects expired payloads', () => {
  const v = signValue({ uid: 'u1', exp: Date.now() - 1000 });
  assert.strictEqual(verifyValue(v), null);
});

test('currentUser hydrates from signed ca_user cookie (serverless fallback)', () => {
  const cookie = signValue({ uid: 'u9', name: 'N', email: 'n@x.com', exp: Date.now() + 60000 });
  const req = { headers: { cookie: `ca_user=${encodeURIComponent(cookie)}` }, session: {} };
  const u = currentUser(req);
  assert.strictEqual(u.id, 'u9');
  assert.strictEqual(req.session.user.id, 'u9');
});

test('requireAuth returns monolith-compatible 401 body', () => {
  const req = { headers: {} };
  let status, body;
  const res = { status: (s) => { status = s; return res; }, json: (b) => { body = b; } };
  requireAuth(req, res, () => { throw new Error('should not pass'); });
  assert.strictEqual(status, 401);
  assert.deepStrictEqual(body, { error: 'auth_required', message: 'Please sign in to continue.' });
});
