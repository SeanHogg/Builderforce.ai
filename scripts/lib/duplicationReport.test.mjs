/** The check script's printed lines: survivors, platform alternatives, the --all listing. `node --test`. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { allGroupLines, duplicationLines } from './duplicationReport.mjs';

test('survivor lines are unchanged: lineage (or grew), match, name, members', () => {
  const lines = duplicationLines({
    survivors: [
      { match: 'exact', name: 'add', members: ['a.ts:1', 'b.ts:2'], lineage: 'introduced' },
      { match: 'renamed', members: ['c.ts'], lineage: 'changed', grew: true },
    ],
  });
  assert.deepEqual(lines, ['  [introduced] exact add — a.ts:1, b.ts:2', '  [grew] renamed — c.ts']);
});

test('regression: platform alternatives print after the survivors', () => {
  const lines = duplicationLines({
    survivors: [{ match: 'exact', name: 'add', members: ['a.ts:1', 'b.ts:2'], lineage: 'persisting' }],
    alternatives: [{ match: 'platform-alternative', name: 'openUrl', members: ['win/open.ts:3', 'mac/open.ts:3'], lineage: 'persisting' }],
  });
  assert.deepEqual(lines, ['  [persisting] exact add — a.ts:1, b.ts:2', '  [platform-alternative] openUrl — win/open.ts:3, mac/open.ts:3']);
});

test('regression: a platform alternative folded into its parent is listed with "(in <parent>)"', () => {
  const lines = duplicationLines({
    survivors: [],
    alternatives: [{ match: 'platform-alternative', name: 'read', members: ['win/fs.cs:10', 'linux/fs.cs:10'], lineage: 'persisting', foldedInto: 'platform-alternative:h1' }],
  });
  assert.deepEqual(lines, ['  [platform-alternative] read — win/fs.cs:10, linux/fs.cs:10 (in platform-alternative:h1)']);
});

test('regression: the --all listing names a platform-alternative group\'s platform', () => {
  const lines = allGroupLines([
    { params: { match: 'exact', name: 'add' }, evidence: [{ path: 'a.js', line: 1 }, { path: 'b.js' }] },
    { params: { match: 'platform-alternative', name: 'openUrl', platform: 'win32' }, evidence: [{ path: 'win/open.ts', line: 3, note: 'win32' }] },
  ]);
  assert.deepEqual(lines, [
    'duplicate-implementations: all 2 duplicate group(s) in the working tree:',
    '  exact add — a.js:1, b.js:?',
    '  platform-alternative [win32] openUrl — win/open.ts:3 win32',
  ]);
});

test('regression: the --all listing marks a folded group "(in <parent>)" exactly as the alternatives listing does (L-b)', () => {
  const [, line] = allGroupLines([
    { params: { match: 'platform-alternative', name: 'read', platform: 'os:linux,win', foldedInto: 'platform-alternative:h1' }, evidence: [{ path: 'win/fs.cs', line: 10 }] },
  ]);
  assert.equal(line, '  platform-alternative [os:linux,win] read — win/fs.cs:10 (in platform-alternative:h1)');
  const [alternative] = duplicationLines({
    survivors: [],
    alternatives: [{ match: 'platform-alternative', name: 'read', members: ['win/fs.cs:10'], lineage: 'persisting', foldedInto: 'platform-alternative:h1' }],
  });
  assert.ok(alternative.endsWith(' (in platform-alternative:h1)') && line.endsWith(' (in platform-alternative:h1)'));
});

test('regression: the --all header says how many of its groups are folded into a platform-alternative parent (L-b)', () => {
  const lines = allGroupLines([
    { params: { match: 'platform-alternative', name: 'FileSystem' }, evidence: [{ path: 'win/fs.cs', line: 1 }] },
    { params: { match: 'platform-alternative', name: 'read', foldedInto: 'platform-alternative:h1' }, evidence: [{ path: 'win/fs.cs', line: 10 }] },
  ]);
  assert.equal(lines[0], 'duplicate-implementations: all 2 duplicate group(s) (1 folded into a platform-alternative parent) in the working tree:');
});
