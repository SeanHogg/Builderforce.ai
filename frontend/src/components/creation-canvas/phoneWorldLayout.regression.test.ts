import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { baseDeclarations, cssRules, mediaDeclarations } from '../../../../packages/knowledge-graph-view/src/testCss';

/*
 * regression: on a 360x780 phone the board stopped 50px above the bottom navigation (it still subtracted a session bar that
 * floats now). The board fills the shell, the World starts at the header's bottom edge, and the docked Brain is a column under it.
 */

const read = (file: string) => readFileSync(resolve(__dirname, file), 'utf8');
const BOARD = read('CreationCanvas.module.css');
const HEADER = read('styles/sessionHeader.module.css');

describe('regression: the phone board fills the shell', () => {
  it('regression: no board height subtracts a bar, in any mode', () => {
    const heights = cssRules(BOARD)
      .filter((rule) => rule.selectors.some((selector) => /\.flowWrap$/.test(selector)))
      .flatMap((rule) => [...rule.body.matchAll(/(?:^|;)height:([^;]+)/g)].map((match) => match[1]));
    expect(heights.length).toBeGreaterThan(0);
    for (const height of heights) expect(height).toBe('100%');
  });

  it('regression: the header floats over the board, so nothing in flow needs that height', () => {
    expect(baseDeclarations(HEADER, '.region')).toContain('position:absolute');
  });
});

describe('regression: nothing stands between the header and what is under it', () => {
  it('regression: the World starts at the header\'s measured edge, and at its 52px before it is measured', () => {
    expect(baseDeclarations(read('styles/surfaces.module.css'), '.worldHost')).toContain('padding-block:var(--canvas-top-chrome-space) var(--composer-space');
    expect(BOARD).toContain('--canvas-top-chrome-space:var(--aw-header-height, 52px)');
    expect(read('hooks/useCanvasChromeBands.ts')).toContain("useChromeSpace(shellRef, '--canvas-top-chrome-space', { edge: 'top' })");
  });

  it('regression: the docked Brain has one line, towards the board, and no rounded corner; a phone\'s sheet keeps its top', () => {
    const dock = baseDeclarations(BOARD, '.brainDock');
    expect(dock).toContain('border:0');
    expect(dock).not.toContain('border-radius');
    for (const [side, line] of [['left', 'right'], ['right', 'left']]) {
      const body = baseDeclarations(BOARD, `.brainDock[data-side='${side}']`);
      expect(body).toContain(`border-${line}:1px solid var(--bf-border)`);
      expect(body).not.toMatch(/border-top|border-radius/);
    }
    expect(BOARD).toMatch(/\.brainDock \{ top:calc\(var\(--canvas-top-chrome-space\) \+ 8px\);[^}]*border-top:1px solid var\(--bf-border\)/);
  });

  it('regression: the brand mark stands in the middle of the rail', () => {
    const cell = mediaDeclarations(read('../../app/globals.css'), '@media (min-width: 768px)', '.shell .topbar-left');
    expect(cell).toContain('width:var(--shell-nav-width-collapsed)');
    expect(cell).toContain('justify-content:center');
  });
});
