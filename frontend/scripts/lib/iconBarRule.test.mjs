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

test('regression: a hand-made ds-tabs row with role="group" is found once, however it is written', () => {
  const file = 'packages/knowledge-graph-view/src/A.tsx';
  for (const text of [
    '<div className="ds-tabs" role="group" aria-label="Mode">',
    '<div role="group" className="hud ds-tabs">',
    '<div\n  className={`ds-tabs ${side}`}\n  onKeyDown={(event) => move(event)}\n  role="group"\n>',
    'el("div", "ds-tabs", [], { role: "group" })',
    '<div className="ds-tabs" role="tablist">',
  ]) assert.deepEqual(keys(file, text), [`${file}#1`], text);
  assert.deepEqual(keys(file, '<div className="ds-tabs" role="group"/>\n<div role="toolbar"/>'), [`${file}#1`, `${file}#2`]);
});

test('regression: another group, the class in prose or a selector, and a group beside a ds-tabs row are not findings', () => {
  const file = 'packages/knowledge-graph-view/src/A.tsx';
  for (const text of [
    '<fieldset role="group" className="ds-card">',
    '<code>.ds-tabs</code> group; <div role="group">',
    `root.querySelector('.ds-tabs[role="group"]')`,
    '<div className="ds-tabs"><div role="group">',
    '<div className="ds-tabs-extra" role="group">',
  ]) assert.deepEqual(keys(file, text), [], text);
});

test('regression: a named row of three or more buttons with no role is found, with or without a count before them', () => {
  const file = 'frontend/src/components/A.tsx';
  const button = "<button onClick={() => run('a')} disabled={!canEdit}>{t('a')}</button>\n";
  for (const text of [
    `<div className={styles.bar} aria-label={t('actions')}>\n${button.repeat(3)}</div>`,
    `<div className={styles.bar} aria-label={t('actions')}>\n  <span>{t('selected', { count })}</span>\n${button.repeat(7)}</div>`,
    `<span aria-label={t('tools', { kind })}><span className={styles.kind}>{kind}</span>${button.repeat(4)}</span>`,
  ]) assert.deepEqual(keys(file, text), [`${file}#1`], text);
});

test('regression: two buttons, an unnamed row, a dialog foot, a role of its own and an <IconBar> are not findings', () => {
  const file = 'frontend/src/components/A.tsx';
  const button = '<button onClick={() => go()}>x</button>';
  for (const text of [
    `<div aria-label="Pager">${button.repeat(2)}</div>`,
    `<div className="foot">${button.repeat(4)}</div>`,
    `<section role="dialog" aria-label="Delete">${button.repeat(3)}</section>`,
    `<div aria-label="Panel"><p>Text</p>${button.repeat(3)}</div>`,
    '<div aria-label="Row"><IconBar mode="actions" label="Row" items={items} value={null} /></div>',
  ]) assert.deepEqual(keys(file, text), [], text);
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
