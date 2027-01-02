import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { expect, it } from 'vitest';
import { baseDeclarations, cssRules } from '../../../../../packages/knowledge-graph-view/src/testCss';

/* regression: the World's bar was a row of bare icons at any width. */
const LOOK = readFileSync(resolve(__dirname, 'worldBarLook.module.css'), 'utf8');
const WORDS = ":global([data-bar-words]) .look :global(.bf-iconbar__item:not([data-iconbar-item='undo'], [data-iconbar-item='redo']) .bf-iconbar__label)";

it('regression: the bar says its words where the World says they fit, and by no width of the window; undo and redo stay icons', () => {
  expect(baseDeclarations(LOOK, WORDS)).toContain('position:static');
  expect(cssRules(LOOK).filter(({ selectors, body }) => selectors.some((selector) => selector.includes('bf-iconbar__label')) && body.includes('position:static')).map(({ within }) => within)).toEqual([[]]);
});

it('regression: each button has its own line, and the bar wears the World\'s bar colours', () => {
  expect(baseDeclarations(LOOK, '.look :global(.bf-iconbar .bf-iconbar__item)')).toContain('border-color:var(--stage-bar-line,');
  expect(baseDeclarations(readFileSync(resolve(__dirname, 'worldObjectBar.module.css'), 'utf8'), '.bar')).toContain('background:var(--stage-bar-bg,');
});
