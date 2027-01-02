/** The stylesheet half of a tour on a phone: its card never lies over the phone's menu. */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { expect, it } from 'vitest';
import { mediaDeclarations } from '../../../../packages/knowledge-graph-view/src/testCss';

const css = readFileSync(resolve(__dirname, 'SectionTour.module.css'), 'utf8');
const card = mediaDeclarations(css, '@media (max-width:600px)', '.card');

it('regression: on a phone the card stands above the menu at the bottom of the screen, and above the prompt where that is higher', () => {
  expect(card).toMatch(/--tour-below:max\(calc\(16px \+ max\(var\(--mobile-nav-height,0px\),env\(safe-area-inset-bottom,0px\)\)\),var\(--tour-bottom,0px\)\)/);
  expect(card).toContain('bottom:var(--tour-below)!important');
});

it('regression: a card taller than the screen scrolls inside itself, so its buttons stay within reach', () => {
  expect(card).toContain('max-height:calc(100dvh - var(--tour-below) - 16px)');
  expect(card).toContain('overflow:auto');
});
