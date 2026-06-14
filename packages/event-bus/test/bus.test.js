import { test } from 'node:test';
import assert from 'node:assert';
import { InMemoryEventBus, safeEnqueue } from '../src/index.js';

test('InMemoryEventBus delivers to named and wildcard handlers, isolates failures', async () => {
  const bus = new InMemoryEventBus();
  const seen = [];
  bus.subscribe('A', (e) => seen.push('A:' + e.payload.x));
  bus.subscribe('A', () => { throw new Error('boom'); });
  bus.subscribe('*', (e) => seen.push('*:' + e.name));
  await bus.publish({ name: 'A', payload: { x: 1 } });
  await bus.publish({ name: 'B', payload: {} });
  assert.deepStrictEqual(seen, ['A:1', '*:A', '*:B']);
});

test('safeEnqueue never throws', async () => {
  await safeEnqueue({ enqueue: async () => { throw new Error('db down'); } }, { name: 'X', payload: {} }, { warn: () => {} });
  await safeEnqueue(null, { name: 'X' });
  assert.ok(true);
});
