import { test } from 'node:test';
import assert from 'node:assert';
import { AppError, AuthRequiredError, ForbiddenError } from '../src/index.js';

test('AppError serializes to monolith-compatible shape', () => {
  const e = new AppError('x_failed', 'boom', 500, { a: 1 });
  assert.deepStrictEqual(e.toJSON(), { error: 'x_failed', message: 'boom', details: { a: 1 } });
});
test('auth errors carry monolith status codes', () => {
  assert.strictEqual(new AuthRequiredError().status, 401);
  assert.strictEqual(new AuthRequiredError().code, 'auth_required');
  assert.strictEqual(new ForbiddenError().status, 403);
});
