import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

/*
 * regression: on a phone the ••• sheet was 34px wide and ran under the prompt and the bottom navigation, so its rows
 * ("Accessible canvas outline" among them) could not be pressed. Its trigger's wrapper is `position:relative` for the desktop
 * popover, which made that 36px button the box `left:0; right:0` were measured in; its `bottom` read `--composer-space`, which is
 * published on the board and not on the header; and the header's layer (20) is under the prompt's (21).
 */

const strip = (css: string) => css.replace(/\/\*[\s\S]*?\*\//g, '');
const read = (file: string) => strip(readFileSync(resolve(__dirname, 'styles', file), 'utf8'));
const phoneRules = (css: string) => css.slice(css.lastIndexOf('@media (max-width:767px)'));
const SHELL = ":global([data-canvas-shell]:not([data-host='editor'])) ";

/** The declarations of the phone rule whose selector list contains exactly this selector. */
function phoneRule(css: string, selector: string): string {
  for (const [, selectors, body] of phoneRules(css).matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    if (selectors!.split(/,\s*(?=:global)/).some((one) => one.trim() === SHELL + selector)) return body!.replace(/\s+/g, '');
  }
  throw new Error(`no phone rule for ${selector}`);
}
const layerOf = (body: string) => Number(/z-index:(\d+)/.exec(body)?.[1]);

const BAR = read('commandBar.module.css');
const HEADER = read('sessionHeader.module.css');
const WORLD_HEADER = strip(readFileSync(resolve(__dirname, '../../../../packages/knowledge-graph-view/src/viewSpec/worldHeader.css'), 'utf8'));
const SHEETS = [".moreMenu[data-placement='sheet']", '.shareMenu', '.templateMenu'];

describe('regression: a phone sheet is laid out in the screen, not in the button that opened it', () => {
  it.each([['.handoffGroup', BAR], ['.sheets', HEADER]])('regression: %s is not the box its sheet is measured in', (wrapper, css) => {
    expect(phoneRule(css, wrapper)).toContain('position:static');
  });

  it.each(SHEETS)('regression: %s spans the screen and ends above the bottom navigation', (sheet) => {
    const rule = phoneRule(BAR, sheet);
    expect(rule).toMatch(/left:(0|8px);/);
    expect(rule).toMatch(/right:(0|8px);/);
    expect(rule).toContain('width:auto');
    expect(rule).toContain('bottom:auto');
    expect(rule).toMatch(/max-height:calc\(100dvh-var\(--mobile-nav-height,0px\)/);
    // Published on the board, which the header is not inside: a rule here that reads it is dropped whole.
    expect(rule).not.toContain('--composer-space');
  });

  it('regression: a header narrower than its controls keeps one row: the project\'s name has the room, and the location is cut where it stands', () => {
    const narrow = WORLD_HEADER.slice(WORLD_HEADER.indexOf('@container aw-header (max-width:690px)')).replace(/\s+/g, '');
    expect(narrow).toContain('.aw-header__project{flex:110;}');
    expect(WORLD_HEADER).not.toContain('aw-header__more');
    const crumbs = /\.aw-header__crumbs\s*\{([^}]*)\}/.exec(WORLD_HEADER)![1]!.replace(/\s+/g, '');
    expect(crumbs).toContain('min-width:0');
    expect(crumbs).toContain('overflow:hidden');
  });

  it('regression: an open sheet is drawn over the prompt', () => {
    const canvas = strip(readFileSync(resolve(__dirname, 'CreationCanvas.module.css'), 'utf8'));
    const dock = layerOf(/\.brainDock\s*\{([^}]*)\}/.exec(canvas)![1]!.replace(/\s+/g, ''));
    const open = /\.region:has\(\[data-placement='sheet'\], \[role='dialog'\][^{]*\{([^}]*)\}/.exec(HEADER)![1]!;
    expect(layerOf(open)).toBeGreaterThan(dock);
    // 360px at 200% is 180x400: the prompt then reaches over the header.
    const short = HEADER.slice(HEADER.indexOf('@media (max-height:480px) and (max-width:767px)'));
    expect(short).toContain('.region');
    expect(layerOf(short.replace(/\s+/g, ''))).toBeGreaterThan(dock);
  });
});
