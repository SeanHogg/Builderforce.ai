import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { baseDeclarations as base, mediaDeclarations } from '../../../../packages/knowledge-graph-view/src/testCss';

const read = (file: string) => readFileSync(resolve(__dirname, file), 'utf8');
const BOARD = read('CreationCanvas.module.css');
describe('regression: Brain owns the composer width', () => {
  it('regression: the input fills the dock without reserving a bottom band', () => {
    const dock = base(read('styles/composer.module.css'), '.composerDock');
    expect(dock).toContain('width:100%');
    expect(dock).toContain('min-width:0');
    expect(dock).not.toContain('position:absolute');
    expect(base(BOARD, '.canvasShell')).toContain('--composer-space:0px');
  });

  it('regression: the outline stands above the prompt\'s measured edge, whatever its width', () => {
    expect(base(read('styles/panels.module.css'), '.canvasOutline')).toContain('bottom:calc(var(--composer-space) + 8px)');
  });

  it('regression: the panels over the board and the pen tray end above the prompt\'s measured edge too', () => {
    const stage = read('styles/stage.module.css');
    expect(base(stage, '.historyPanel')).toContain('bottom:calc(var(--composer-space) + 8px)');
    expect(base(stage, '.mergePanel')).toContain('inset:calc(var(--canvas-top-chrome-space) + 8px) 14px calc(var(--composer-space) + 8px) auto');
    expect(base(stage, '.changeSetPanel')).toContain('max-height:calc(100% - var(--canvas-top-chrome-space) - var(--composer-space) - 16px)');
    expect(base(stage, '.drawingToolbar')).toContain('bottom:max(96px,calc(var(--composer-space) + 8px))');
    expect(mediaDeclarations(stage, '@media(max-width:767px)', '.drawingToolbar')).toContain('bottom:max(120px,calc(var(--composer-space) + 8px))');
  });
});

it('regression: the prompt inside the World does not step clear of the Brain dock a second time', () => {
  const inside = base(read('styles/surfaces.module.css'), '.worldHost > *');
  expect(inside).toContain('--brain-dock-left:0px');
  expect(inside).toContain('--brain-dock-right:0px');
});
