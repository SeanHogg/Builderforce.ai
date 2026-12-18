import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mergeBaseline, pruneBaseline } from './reactHooksBaseline.mjs';

const map = (entries) => new Map(Object.entries(entries));

test('regression: prune lowers an entry and drops one measured at zero', () => {
  const { next, lowered } = pruneBaseline(map({ 'a.tsx': 3, 'b.tsx': 2 }), map({ 'a.tsx': 1 }));
  assert.deepEqual([...next], [['a.tsx', 1]]);
  assert.deepEqual(lowered, [{ file: 'a.tsx', was: 3, now: 1 }, { file: 'b.tsx', was: 2, now: 0 }]);
});

test('regression: prune never raises an entry and never adds a file', () => {
  const { next, above } = pruneBaseline(map({ 'a.tsx': 2 }), map({ 'a.tsx': 5, 'new.tsx': 4 }));
  assert.deepEqual([...next], [['a.tsx', 2]]);
  assert.deepEqual(above, [{ file: 'a.tsx', was: 2, now: 5 }]);
});

test('regression: prune keeps the entry of a file whose lint result is fatal, erroring or ignored (it reads as zero)', () => {
  const { next, lowered, kept } = pruneBaseline(
    map({ 'fatal.tsx': 4, 'real.tsx': 3 }),
    map({}),
    new Set(['fatal.tsx']),
  );
  assert.deepEqual([...next], [['fatal.tsx', 4]]);
  assert.deepEqual(kept, ['fatal.tsx']);
  assert.deepEqual(lowered, [{ file: 'real.tsx', was: 3, now: 0 }]);
});

test('mergeBaseline still lowers only', () => {
  const { next } = mergeBaseline(map({ 'a.tsx': 2 }), map({ 'a.tsx': 1 }), ['a.tsx'], false);
  assert.deepEqual([...next], [['a.tsx', 1]]);
});
