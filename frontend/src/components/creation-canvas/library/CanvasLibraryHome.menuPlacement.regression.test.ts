import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { baseDeclarations, cssRules } from '../../../../../packages/knowledge-graph-view/src/testCss';

/*
 * regression: the library's composer sits mid-page, and its `/` menu always opened upward under a 34dvh cap. At 1280x720 and on
 * phones the agent rows were cut; at 768x1024 the menu's top was under the drawer header, so its tabs could not be clicked.
 * The composer also moves up when its starter chips go away, so no width has dependable room above it: the menu opens downward.
 * jsdom lays nothing out, so the stylesheet's own rules are read here.
 */

const CSS = readFileSync(resolve(__dirname, 'CanvasLibraryHome.module.css'), 'utf8');
const MENU = '.composer :global(.bf-pmenu__pop--tabs)';
const BASE = baseDeclarations(CSS, MENU);

describe('regression: the `/` menu on the library home fits where it opens', () => {
  it('regression: the menu opens below the composer', () => {
    expect(BASE).toMatch(/(^|;)bottom:auto(;|$)/);
    expect(BASE).toMatch(/(^|;)top:calc\(100% \+ 8px\)(;|$)/);
  });

  it('regression: the 34dvh cap that cut the rows is gone', () => {
    expect(BASE).toContain('max-height:min(44dvh,520px)');
    expect(BASE).not.toContain('34dvh');
  });

  it('regression: no @media block places the menu differently at some width', () => {
    const nested = cssRules(CSS).filter((rule) => rule.within.length > 0 && rule.selectors.some((selector) => selector.includes('.bf-pmenu__pop--tabs')));
    expect(nested).toEqual([]);
  });
});
