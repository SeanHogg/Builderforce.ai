import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { cssRules, mediaDeclarations } from '../../../../packages/knowledge-graph-view/src/testCss';

/*
 * regression: on a 360x780 phone the board stopped 50px above the bottom navigation (it still subtracted a session bar that
 * floats now), and the Brain pill sat on the World's timeline. The board fills the shell, and the pill sits in the floating
 * prompt's header row, or above the timeline when there is no floating prompt.
 */

const read = (file: string) => readFileSync(resolve(__dirname, file), 'utf8');
const BOARD = read('CreationCanvas.module.css');
const BRAIN = read('styles/brain.module.css');
const COMPOSER = read('styles/composer.module.css');
const CHROME = read('styles/chrome.module.css');
const PHONE = '@media (max-width:767px)';
const SHELL = ":global([data-canvas-shell]:not([data-host='editor'])) ";
const PILL = ".brainDockLauncher[data-prompt='float']";
const layerOf = (body: string) => Number(/z-index:(\d+)/.exec(body)?.[1]);

describe('regression: the phone board fills the shell', () => {
  it('regression: no board height subtracts a bar, in any mode', () => {
    const heights = cssRules(BOARD)
      .filter((rule) => rule.selectors.some((selector) => /\.flowWrap$/.test(selector)))
      .flatMap((rule) => [...rule.body.matchAll(/(?:^|;)height:([^;]+)/g)].map((match) => match[1]));
    expect(heights.length).toBeGreaterThan(0);
    for (const height of heights) expect(height).toBe('100%');
  });

  it('regression: the app bar floats over the board, so nothing in flow needs that height', () => {
    expect(mediaDeclarations(CHROME, PHONE, `${SHELL}.canvasPhoneChrome`)).toContain('position:absolute');
  });
});

describe('regression: the Brain pill covers neither the World nor its timeline', () => {
  const pill = mediaDeclarations(BRAIN, PHONE, SHELL + PILL);

  it('regression: with a floating prompt it sits inside the prompt\'s header row, below its measured top edge', () => {
    expect(pill).toContain('bottom:calc(var(--composer-space) - 37px)');
    expect(pill).toContain('height:32px');
    expect(pill).toContain('max-width:170px');
    expect(pill).toContain('margin-inline:auto');
    expect(mediaDeclarations(BRAIN, PHONE, `${SHELL}.brainDockLauncherText`)).toContain('text-overflow:ellipsis');
  });

  it('regression: the prompt\'s name ends before the pill starts', () => {
    const name = mediaDeclarations(COMPOSER, PHONE, ":global([data-canvas-shell]:not([data-host='editor']):has([data-testid='canvas-brain-launcher'][data-prompt='float'])) .promptChromeName");
    const inset = 14; // the prompt's 10px padding and its header row's 4px
    expect(inset + Number(/max-width:(\d+)px/.exec(name)![1])).toBeLessThan(Number(/(?:^|;)left:(\d+)px/.exec(pill)![1]));
  });

  it('regression: it is drawn over the prompt and under an open phone sheet', () => {
    const prompt = layerOf(cssRules(COMPOSER).find((rule) => rule.within.length === 0 && rule.selectors.includes('.composerDock'))!.body);
    const sheet = layerOf(mediaDeclarations(CHROME, PHONE, `${SHELL}.canvasPhoneChrome:has([data-placement='sheet'], [role='dialog'], .templateFilters)`));
    const short = layerOf(mediaDeclarations(CHROME, '@media (max-height:480px) and (max-width:767px)', `${SHELL}.canvasPhoneChrome`));
    expect(layerOf(pill)).toBeGreaterThan(prompt);
    expect(sheet).toBeGreaterThan(layerOf(pill));
    expect(short).toBeGreaterThan(layerOf(pill));
  });

  it('regression: it steps aside while one of the prompt\'s own menus is open over that row', () => {
    const open = cssRules(BRAIN).find((rule) => rule.body.includes('visibility:hidden') && rule.selectors.some((selector) => selector.endsWith(PILL)));
    expect(open?.within).toEqual([PHONE]);
    expect(open?.selectors[0]).toContain("[aria-expanded='true']");
  });

  it('regression: with no floating prompt it clears the World\'s 64px timeline, and the site card clears it', () => {
    const away = mediaDeclarations(BRAIN, PHONE, ":global([data-canvas-shell]:not([data-host='editor']):has(.aw-timeline)) .brainDockLauncher:not([data-prompt='float'])");
    expect(away).toContain('bottom:calc(var(--composer-space) + 72px)');
    expect(mediaDeclarations(BOARD, PHONE, ".flowWrap:has([data-testid='canvas-brain-launcher']:not([data-prompt='float'])) :global(.aw-stage > .aw-sign[data-guidance])")).toContain('bottom:60px');
  });

  it('regression: a desktop and the editor host never read the new placement', () => {
    for (const rule of cssRules(BRAIN)) {
      for (const selector of rule.selectors.filter((one) => one.includes('data-prompt') || one.includes('brainDockLauncherText'))) {
        expect(rule.within, selector).toEqual([PHONE]);
        expect(selector).toContain("[data-canvas-shell]:not([data-host='editor'])");
      }
    }
  });
});
