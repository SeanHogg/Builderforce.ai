import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { baseDeclarations as base, mediaDeclarations } from '../../../../packages/knowledge-graph-view/src/testCss';

/*
 * regression: with the Brain docked on a 1280px screen the floating prompt was 110px wide: its side margins were a fixed 300px
 * whatever the stage had left. It grew very tall, its measured band (`--composer-space`) with it, and the World got no height.
 * jsdom lays nothing out, so the stylesheet's own numbers are put through the same clamp here.
 */

const read = (file: string) => readFileSync(resolve(__dirname, file), 'utf8');
const BOARD = read('CreationCanvas.module.css');
const px = (body: string, property: string) => Number(new RegExp(`${property}:(\\d+)px`).exec(body)![1]);

const DOCK = base(read('styles/composer.module.css'), '.composerDock');
const WIDE = base(BOARD, '.flowWrap');
const NARROW = mediaDeclarations(BOARD, '@media (max-width:1100px)', '.flowWrap');
const LEAST = Number(/--prompt-margin:clamp\((\d+)px,/.exec(DOCK)![1]);

/** The prompt's width on a stage (the board less the docked Brain) of `stage` px. */
function promptWidth(stage: number, vars = WIDE): number {
  const width = px(vars, '--prompt-width');
  const margin = Math.min(px(vars, '--prompt-corner'), Math.max(LEAST, (stage - width) / 2));
  return Math.min(width, stage - 2 * margin);
}

describe('regression: the floating prompt keeps a usable width', () => {
  it('regression: both sides use the one shrinking margin, measured on the stage without the docked Brain', () => {
    expect(DOCK).toContain('(100% - var(--brain-dock-left,0px) - var(--brain-dock-right,0px) - var(--prompt-width)) / 2,var(--prompt-corner))');
    for (const side of ['left', 'right']) {
      expect(DOCK).toContain(`;${side}:calc(var(--prompt-margin) + var(--brain-dock-${side},0px))`);
    }
    expect(DOCK).toContain('max-width:var(--prompt-width)');
  });

  it('regression: 1280px with the Brain docked, 1024px, and an editor-sized stage all have a usable prompt', () => {
    expect(promptWidth(710)).toBe(678);
    expect(promptWidth(630, NARROW)).toBe(520);
    expect(promptWidth(352, NARROW)).toBe(320);
  });

  it('regression: a wide stage is as before', () => {
    expect(promptWidth(1300)).toBe(700);
    expect(promptWidth(1900)).toBe(700);
  });
});

describe('regression: the wider prompt covers nothing', () => {
  it('regression: the mini map and its close button rise above the prompt where the stage cannot hold them side by side', () => {
    const lift = /--canvas-minimap-lift:clamp\(0px,\(var\(--prompt-width\) \+ (\d+)px - \(100% - var\(--brain-dock-left,0px\) - var\(--brain-dock-right,0px\)\)\) \* \d+,var\(--composer-space\)\)/.exec(WIDE);
    // The mini map: 200px and its 15px margin, on each side of a centred prompt.
    expect(Number(lift?.[1])).toBeGreaterThanOrEqual(2 * 215);
    const chrome = read('../canvas/CanvasCommands.module.css');
    expect(base(chrome, ':global(.react-flow__panel).boardChrome.boardChrome')).toContain('margin-bottom:calc(15px + var(--canvas-minimap-lift,0px))');
    expect(base(chrome, '.minimapClose')).toContain('margin-bottom:var(--canvas-minimap-lift,0px)');
  });

  it('regression: the board in the World panel, which already ends above the prompt, lifts nothing', () => {
    expect(base(read('stage/objectHost.module.css'), '.boardFrame[data-in-panel]')).toContain('--canvas-minimap-lift:0px');
  });

  it('regression: the Brain launcher and the outline stand above the prompt\'s measured edge, whatever its width', () => {
    expect(base(read('styles/brain.module.css'), '.brainDockLauncher')).toContain('bottom:calc(var(--composer-space) + 8px)');
    expect(base(read('styles/panels.module.css'), '.canvasOutline')).toContain('bottom:calc(var(--composer-space) + 8px)');
  });

  it('regression: the panels over the board and the pen tray end above the prompt\'s measured edge too', () => {
    const stage = read('styles/stage.module.css');
    expect(base(stage, '.historyPanel')).toContain('bottom:calc(var(--composer-space) + 8px)');
    expect(base(stage, '.mergePanel')).toContain('inset:var(--canvas-top-chrome-space) 14px calc(var(--composer-space) + 8px) auto');
    expect(base(stage, '.changeSetPanel')).toContain('max-height:calc(100% - var(--canvas-top-chrome-space) - var(--composer-space) - 8px)');
    expect(base(stage, '.drawingToolbar')).toContain('bottom:max(96px,calc(var(--composer-space) + 8px))');
    expect(mediaDeclarations(stage, '@media(max-width:767px)', '.drawingToolbar')).toContain('bottom:max(120px,calc(var(--composer-space) + 8px))');
    // Known before the prompt is measured; `useChromeSpace` publishes 0px while there is no floating prompt.
    expect(WIDE).toMatch(/--composer-space:\d+px/);
  });
});

it('regression: the prompt inside the World does not step clear of the Brain dock a second time', () => {
  const inside = base(read('styles/surfaces.module.css'), '.worldHost > *');
  expect(inside).toContain('--brain-dock-left:0px');
  expect(inside).toContain('--brain-dock-right:0px');
});
