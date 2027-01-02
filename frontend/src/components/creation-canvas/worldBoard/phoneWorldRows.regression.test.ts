import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { baseDeclarations, cssRules, mediaDeclarations } from '../../../../../packages/knowledge-graph-view/src/testCss';

/*
 * regression: at 360 px the questions, the mode switch, the map tools, the site card, the timeline and the object bar overlapped,
 * and the World had 384 px. The questions and the timeline fold behind the object bar's tools icon, and what stands over the foot
 * of the stage is stacked from shared heights.
 */

const read = (file: string) => readFileSync(resolve(__dirname, file), 'utf8');
const BAR = read('worldObjectBar.module.css');
const PHONE = '@media (max-width:767px)';
const SHELL = ":global([data-canvas-shell]:not([data-host='editor']))";
const WITH_BAR = `${SHELL}:has(.bar)`;
const STAGE = ':global([data-world-stage])';
const FOLDED =`${SHELL}:has(.bar[data-tools='folded'])`;
const on = (selector: string) => mediaDeclarations(BAR, PHONE, selector);
const px = (body: string, property: string) => Number(new RegExp(`(?:^|;)${property}:(\\d+)px`).exec(body)?.[1]);

describe('regression: the World\'s rows on a phone', () => {
  it('regression: the questions and the timeline are put away until the tools icon is pressed', () => {
    expect(on(`${FOLDED} :global(:is(.aw-hud-slot, .aw-timeline))`)).toContain('display:none');
  });

  it('regression: with no bar to bring them back (the pen, a presentation, a covered ground) nothing is put away', () => {
    const away = cssRules(BAR).filter((rule) => rule.body.includes('display:none'));
    expect(away.length).toBeGreaterThan(0);
    // A scrollbar that is not drawn is no row.
    for (const selector of away.flatMap((rule) => rule.selectors).filter((name) => !name.endsWith('::-webkit-scrollbar'))) expect(selector.startsWith(FOLDED), selector).toBe(true);
    expect(BAR).not.toContain(':not(:has(');
  });

  it('regression: the object bar stands over the timeline while it is out, never on it', () => {
    // The timeline's height is measured (`WorldObjectBar`), so the stylesheet names none but the folded 0.
    expect(cssRules(BAR).flatMap((rule) => rule.body.match(/--world-foot:[^;]+/g) ?? [])).toEqual(['--world-foot:0px']);
    expect(on(`${SHELL} .bar`)).toContain('bottom:calc(max(var(--composer-space,0px),var(--world-foot)) + var(--world-gap))');
  });

  it('regression: the site card clears the object bar, and folded it is one line', () => {
    expect(on(WITH_BAR)).toContain('--world-bar:calc(var(--world-ctl) + 10px)'); // its padding and border
    expect(on(`${WITH_BAR} :global(.aw-stage > .aw-sign[data-guidance])`)).toContain('bottom:calc(var(--aw-foot) + var(--world-gap))');
    expect(on(`${FOLDED} :global(.aw-stage > .aw-sign[data-guidance][data-named] .aw-sign__hd)`)).toContain('display:none');
  });

  it('regression: every control of the World is 40 px or more', () => {
    for (const row of ['.aw-topbar', '.aw-zoomrail']) {
      const body = on(`${SHELL}:has(.bar) :global(${row})`);
      expect(px(body, '--bf-ctl-size'), row).toBeGreaterThanOrEqual(40);
      expect(px(body, '--aw-rail-ctl'), row).toBeGreaterThanOrEqual(40);
    }
    expect(on(`${SHELL} .bar`)).toContain('--bf-ctl-size:var(--world-ctl)');
    expect(px(on(WITH_BAR), '--world-ctl')).toBeGreaterThanOrEqual(40);
  });

  it('regression: the bar steps aside for the World\'s side panel, and only from sight, so nothing unfolds behind it', () => {
    expect(on(":global([data-canvas-shell]:not([data-host='editor']):has(.aw-shell[data-open])) .bar")).toBe('visibility:hidden;');
  });

  it('regression: the World is told how much of its foot the prompt and the bar cover, at every width', () => {
    expect(baseDeclarations(BAR, `${WITH_BAR} ${STAGE}`)).toBe('--aw-foot:calc(max(var(--composer-space,0px),var(--world-foot,64px)) - var(--world-foot,64px) + var(--world-gap,8px) + var(--world-bar,42px));');
  });

  it('regression: the bar stands over the prompt, or with none over the timeline, and never on it', () => {
    expect(baseDeclarations(BAR, '.bar')).toContain('bottom:calc(max(var(--composer-space,0px),var(--world-foot,64px)) + 8px)');
  });

  it('regression: the bar is swiped and draws no scrollbar', () => {
    expect(baseDeclarations(BAR, '.bar')).toContain('overflow-x:auto;scrollbar-width:none');
    for (const row of ['.bar::-webkit-scrollbar', '.bar > :global(.bf-iconbar)::-webkit-scrollbar']) expect(baseDeclarations(BAR, row), row).toBe('display:none;');
  });

  it('regression: an empty prompt is one line', () => {
    expect(mediaDeclarations(read('../styles/composer.module.css'), PHONE, `${SHELL} .composer textarea:placeholder-shown`)).toBe('height:34px;');
  });

  it('a desktop and the editor\'s World read none of it', () => {
    const own = new Set(['.bar', ".bar :global([data-iconbar-item='fit'])", '.bar > :global(.bf-iconbar)', '.bar::-webkit-scrollbar', '.bar > :global(.bf-iconbar)::-webkit-scrollbar', `${WITH_BAR} ${STAGE}`]);
    for (const rule of cssRules(BAR)) {
      for (const selector of rule.selectors.filter((one) => !own.has(one))) {
        expect(rule.within, selector).toEqual([PHONE]);
        expect(selector).toContain("[data-canvas-shell]:not([data-host='editor'])");
      }
    }
  });
});
