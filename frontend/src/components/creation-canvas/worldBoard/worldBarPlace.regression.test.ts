import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { expect, it } from 'vitest';
import { baseDeclarations, cssRules, mediaDeclarations } from '../../../../../packages/knowledge-graph-view/src/testCss';

/* regression: the World's bar went with any open panel, and with it the Stop of what was still running. */
const LOOK = readFileSync(resolve(__dirname, 'worldBarLook.module.css'), 'utf8');
const NARROW = '@media (max-width:1149px)';

it('regression: under 1150 px an open panel puts the bar away; from 1150 px the bar stands beside it, unless the panel leaves it no usable width', () => {
  expect(mediaDeclarations(LOOK, NARROW, ':global([data-canvas-shell]:has(.aw-shell[data-open])) .web')).toBe('visibility:hidden;');
  expect(baseDeclarations(LOOK, ':global([data-canvas-shell][data-panel-fills]) .web')).toBe('visibility:hidden;');
  expect(cssRules(LOOK).filter((rule) => rule.body.includes('visibility:hidden')).map((rule) => rule.within)).toEqual([[NARROW], []]);
});

it('regression: where the panel leaves the bar no usable width in a wide window, the Stop stands in for it, in a host\'s World too', () => {
  expect(baseDeclarations(LOOK, ':global(body:has([data-panel-fills])) .covered')).toBe('display:flex;');
  const hud = readFileSync(resolve(__dirname, '../../../../../packages/knowledge-graph-view/src/viewSpec/worldHud.css'), 'utf8');
  expect(baseDeclarations(hud, '.aw-shell[data-panel-fills] .aw-tools.aw-tools')).toBe('display:none;');
});

it('regression: at 360 px the bar shows that it goes on, on the box that scrolls', () => {
  const bar = readFileSync(resolve(__dirname, 'worldObjectBar.module.css'), 'utf8');
  expect(mediaDeclarations(bar, '@media (max-width:767px)', '.bar')).toContain('background:var(--bar-more)');
  expect(baseDeclarations(LOOK, '.look')).toMatch(/^--bar-more:.*local.*scroll/);
  expect(baseDeclarations(LOOK, '.look > :global(.bf-iconbar)')).toBe('background:var(--bar-more);');
});

it('regression: the bar\'s menu and its Stop take their shadow from the theme', () => {
  for (const css of [LOOK, readFileSync(resolve(__dirname, 'worldToolsMenu.module.css'), 'utf8')]) expect(css).not.toMatch(/rgba?\(/);
});

/* regression: only a wide panel moved the bar, and by a fixed width, so a narrow, a dragged and a docked one lay under it. */
it('regression: from 1150 px it stands in the middle of what the open panel and the chat dock leave, and is never wider', () => {
  const bar = baseDeclarations(readFileSync(resolve(__dirname, 'worldObjectBar.module.css'), 'utf8'), '.bar');
  expect(bar).toContain('left:calc(50% + (var(--brain-dock-left,0px) - var(--brain-dock-right,0px) + var(--aw-panel,0px)) / 2)');
  expect(bar).toContain('max-width:calc(100% - var(--brain-dock-left,0px) - var(--brain-dock-right,0px) - var(--aw-panel,0px) - 16px)');
  expect(LOOK).not.toContain('data-wide');
});

it('regression: in a World its host draws the same holds, and under 1150 px the bar\'s box goes, so there is one Stop', () => {
  const hud = readFileSync(resolve(__dirname, '../../../../../packages/knowledge-graph-view/src/viewSpec/worldHud.css'), 'utf8');
  expect(baseDeclarations(hud, '.aw-tools')).toContain('left:calc(50% + var(--aw-panel,0px) / 2)');
  expect(mediaDeclarations(hud, NARROW, '.aw-shell[data-open] .aw-tools.aw-tools')).toBe('display:none;');
});

it('regression: Look / Walk / Design stand beside an open panel, not under it', () => {
  const hud = readFileSync(resolve(__dirname, '../../../../../packages/knowledge-graph-view/src/viewSpec/worldHud.css'), 'utf8');
  expect(baseDeclarations(hud, '.aw-topbar')).toContain('left:max(40px,calc(var(--aw-panel,0px) + 12px))');
});

it('regression: a long session name is cut in the menu that asks which session', () => {
  const menu = readFileSync(resolve(__dirname, 'worldToolsMenu.module.css'), 'utf8');
  expect(baseDeclarations(menu, '.connect')).toContain('grid-template-columns:minmax(0,1fr)');
  expect(baseDeclarations(menu, '.connect > :global(.bf-iconbar .bf-iconbar__label)')).toContain('text-overflow:ellipsis');
});

it('regression: the Stop stands in for the bar exactly where the bar is put away', () => {
  expect(mediaDeclarations(LOOK, NARROW, ':global(body:has(.aw-shell[data-open])) .covered')).toBe('display:flex;');
  expect(cssRules(LOOK).filter((rule) => rule.selectors.includes('.covered')).map((rule) => rule.body)).toEqual(['display:none;']);
});
