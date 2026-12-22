import test from 'node:test';
import assert from 'node:assert/strict';
import { runLab } from '../js/lib/lab.js';
test('clean suite stays above 90% (regression guard)', () => assert.ok(runLab({ noise: 0 }).accuracy >= 0.9));
test('noise lowers accuracy and is deterministic', () => {
  const a = runLab({ noise: 0.5 }), b = runLab({ noise: 0.5 });
  assert.equal(a.right, b.right); assert.ok(a.accuracy < runLab({ noise: 0 }).accuracy);
});
