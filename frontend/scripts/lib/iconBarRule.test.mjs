import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { evaluateRatchet } from '../../../scripts/lib/ratchet.mjs';
import { iconBarRule as rule } from './iconBarRule.mjs';

const keys = (file, text) => rule.run(new Map([[file, text]])).map((finding) => finding.key);

test('regression: every spelling of a hand-made tab strip or toolbar is found, in the web, the packages and both clients', () => {
  for (const [file, text] of [
    ['frontend/src/components/A.tsx', '<div role="tablist">'],
    ['packages/brain-ui/src/B.tsx', "<div role={asTabs ? 'tablist' : undefined}>"],
    ['packages/agent-world/src/c.ts', 'el("div", "x", [], { role: "toolbar" })'],
    ['clients/chrome/src/d.ts', "node.setAttribute('role', 'toolbar')"],
    ['clients/vscode/webview/src/E.tsx', '<div\n  role="toolbar"\n>'],
  ]) assert.deepEqual(keys(file, text), [`${file}#1`], file);
});

test('regression: the owner, tests, comments, selectors and other roles are not findings', () => {
  const row = '<div role="tablist">';
  for (const [file, text] of [
    ['packages/design-system/src/react/IconBar.tsx', row],
    ['frontend/src/components/A.test.tsx', row],
    ['packages/brain-ui/dist/index.js', row],
    ['frontend/src/a.tsx', `/* ${row} */\n// ${row}`],
    ['frontend/src/b.ts', `root.querySelector('[role="tablist"]')`],
    ['frontend/src/c.tsx', '<div role="tab" aria-label="toolbar">'],
  ]) assert.deepEqual(keys(file, text), [], file);
});

test('regression: moving a row keeps its key, one fewer passes and one more in the same file fails', () => {
  const file = 'frontend/src/A.tsx';
  const row = '<div role="tablist">\n';
  assert.deepEqual(keys(file, `\n\n\n${row}`), keys(file, row));
  const dir = mkdtempSync(join(tmpdir(), 'icon-bar-'));
  try {
    const baselinePath = join(dir, 'baseline.txt');
    writeFileSync(baselinePath, `${file}#1\n${file}#2\n`);
    const run = (rows) => evaluateRatchet(
      { ...rule.ratchet, baselinePath, findings: keys(file, row.repeat(rows)).map((key) => ({ key })) }, new Map(),
    );
    assert.equal(run(2).code, 0);
    assert.equal(run(1).code, 0);
    assert.equal(run(0).code, 0);
    assert.deepEqual([run(3).code, run(3).added], [1, [`${file}#3`]]);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
