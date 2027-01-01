/** The phone's controls: a visible keyboard focus (ONE shared ring) and a finger's size (ONE shared token), which a mouse never sees. */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { baseDeclarations, cssRules, mediaDeclarations } from '../../../../packages/knowledge-graph-view/src/testCss';

const here = dirname(fileURLToPath(import.meta.url));
const read = (file: string) => readFileSync(join(here, file), 'utf8');
const PACKAGES = '../../../../packages';
const TOKENS = read(`${PACKAGES}/design-system/src/tokens.css`);
const GLOBALS = read('../../app/globals.css');
const CHROME = read('styles/chrome.module.css');
const COMPOSER = read('styles/composer.module.css');
const BRAIN = read('styles/brain.module.css');
const HEADER = read('styles/studioHeader.module.css');
const WORLD = `${PACKAGES}/knowledge-graph-view/src`;
const OVERLAYS = read(`${WORLD}/stage/world/worldOverlays.css`);
const SURFACE = read(`${WORLD}/viewSpec/agentWorldSurface.css`);
const FINGER = 'var(--bf-touch-min';

describe('keyboard focus', () => {
  it('regression: one shared ring, and the controls that hid it do not any more', () => {
    const ring = cssRules(TOKENS).find((rule) => rule.selectors.some((selector) => selector.startsWith(':where(a[href], button')));
    // With a fallback: without the token the whole outline would be dropped.
    expect(ring?.body).toContain('outline:2px solid var(--bf-accent,Highlight)');
    const shared: Array<[string, string[]]> = [
      [GLOBALS, ['.nav-sessions__resizer', '.nav-sessions__close']],
      [CHROME, ['.sessionActionButton', '.canvasAppBarButton', '.canvasAppBarTitle', '.canvasAppBarFaces']],
      [COMPOSER, ['.promptChrome button', '.promptResizeHandle', '.composerActionsTrigger']],
      [BRAIN, ['.brainDockLauncher']],
      [read(`${WORLD}/roomDesigner/roomDesigner.css`), ['.aw-rd-tile']],
    ];
    for (const [css, controls] of shared) for (const control of controls) {
      const hides = cssRules(css).filter((rule) => rule.body.includes('outline:none') && rule.selectors.some((s) => s === control || s === `${control}:focus` || s === `${control}:focus-visible`));
      expect(hides, control).toEqual([]);
    }
  });

  it('regression: the canvas\'s name shows focus on its edge, with no ring on a mouse click', () => {
    const name = baseDeclarations(GLOBALS, '.nav-sessions__title-input:focus');
    expect(name).toContain('outline:none');
    expect(name).toContain('border-color:var(--focus-color)');
  });

  it('regression: the canvas handles and the prompt box draw their own', () => {
    expect(baseDeclarations(read(`${WORLD}/stage/interaction/interaction.css`), '.aw-handle:focus-visible > i')).toContain('outline:2px solid');
    expect(baseDeclarations(read(`${PACKAGES}/brain-ui/styles.css`), '.bf-cmp-input:focus-visible')).toContain('outline:2px solid');
  });
});

describe('a finger\'s size', () => {
  it('regression: the token is 40px for a coarse pointer and nothing for a mouse', () => {
    expect(mediaDeclarations(TOKENS, '@media (pointer: coarse)', ':root')).toContain('--bf-touch-min:40px');
    expect(baseDeclarations(TOKENS, ':root')).toContain('--bf-touch-min:0px');
  });

  it('regression: the header, composer, panel and plate controls are sized by it', () => {
    const sized: Array<[string, string]> = [
      [CHROME, '.canvasAppBarFaces'], [CHROME, '.canvasAppBar .sessionActionButton'], [HEADER, '.compactSwitcher > .pill'], [COMPOSER, '.promptChrome button'],
      [read(`${WORLD}/viewSpec/worldHeader.css`), '.aw-header-tools .aw-iconbtn'], [SURFACE, '.aw-drawer__head .aw-close'],
      [SURFACE, '.aw-drawer:not([data-open=true]) .aw-chevron::before'], [OVERLAYS, 'button.aw-place-plate__row::before'], [OVERLAYS, '.aw-plate:not([data-cpt="dot"])::before'],
    ];
    for (const [css, selector] of sized) expect(baseDeclarations(css, selector), selector).toContain(FINGER);
  });

  it('regression: wrapped place names stand as far apart as their targets reach', () => {
    expect(baseDeclarations(OVERLAYS, '.aw-place-plate')).toContain(FINGER);
  });

  it('regression: the prompt\'s grip lies between the Brain pill and the row\'s buttons, and the pill is as high as the row', () => {
    const phone = '@media (max-width:767px) and (pointer:coarse)';
    const grip = mediaDeclarations(COMPOSER, phone, '.promptChrome + .composerCard > .promptResizeHandle');
    const px = (name: string) => Number(new RegExp(`(?:^|;)${name}:(-?\\d+)px`).exec(grip)![1]);
    expect(px('height')).toBeGreaterThanOrEqual(40);
    // The pill ends 176px into the card at most (left 16, 170 wide, the card 10px in); the buttons are 2 × 40, 6 apart, 4 from the end.
    expect(px('left')).toBeGreaterThanOrEqual(176);
    expect(px('right')).toBeGreaterThanOrEqual(90);
    const pill = mediaDeclarations(BRAIN, '@media (max-width:767px)', ":global([data-canvas-shell]:not([data-host='editor'])) .brainDockLauncher[data-prompt='float']");
    expect(pill).toContain('min-height:var(--bf-touch-min');
    expect(pill).toContain('margin-bottom:min(0px,calc(28px - var(--bf-touch-min');
  });
});
