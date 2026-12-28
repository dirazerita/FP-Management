import assert from 'node:assert/strict';
import { test } from 'node:test';
import { eased } from '../src/renderer/parallax';

test('latar mengikuti guliran di awal, lalu berhenti sebelum pemandangan habis', () => {
  assert.equal(eased(0), 0); assert.equal(eased(-50), 0);
  assert.ok(eased(20) > 18 && eased(20) < 20);
  assert.ok(eased(200) > eased(100)); assert.ok(eased(100_000) <= 260);
});
