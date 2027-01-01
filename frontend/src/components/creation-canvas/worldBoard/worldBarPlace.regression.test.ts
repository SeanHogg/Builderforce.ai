import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { expect, it } from 'vitest';
import { cssRules, mediaDeclarations } from '../../../../../packages/knowledge-graph-view/src/testCss';

/* regression: the World's bar went with any open panel, and with it the Stop of what was still running. */
const LOOK = readFileSync(resolve(__dirname, 'worldBarLook.module.css'), 'utf8');
const NARROW = '@media (max-width:1149px)';

it('regression: under 1150 px an open panel puts the bar away, and only there; from 1150 px the bar stands beside it', () => {
  expect(mediaDeclarations(LOOK, NARROW, ':global([data-canvas-shell]:has(.aw-shell[data-open])) .web')).toBe('visibility:hidden;');
  expect(cssRules(LOOK).filter((rule) => rule.body.includes('visibility:hidden')).map((rule) => rule.within)).toEqual([[NARROW]]);
});

it('regression: the Stop stands in for the bar exactly where the bar is put away', () => {
  expect(mediaDeclarations(LOOK, NARROW, ':global(body:has(.aw-shell[data-open])) .covered')).toBe('display:flex;');
  expect(cssRules(LOOK).filter((rule) => rule.selectors.includes('.covered')).map((rule) => rule.body)).toEqual(['display:none;']);
});
