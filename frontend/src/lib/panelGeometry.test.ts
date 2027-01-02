import { describe, expect, it } from 'vitest';
import {
  clampDragWidth,
  MIN_DRAG_PX,
  snapPanelWidth,
  stepPanelWidth,
} from './panelGeometry';

describe('snapPanelWidth — the drag releases onto one of three names, never a fourth', () => {
  const hostWidth = 1600;

  it('settles on sheet below 760px', () => {
    expect(snapPanelWidth({ px: 400, hostWidth })).toBe('sheet');
    expect(snapPanelWidth({ px: 759, hostWidth })).toBe('sheet');
  });

  it('settles on wide from 760px up', () => {
    expect(snapPanelWidth({ px: 760, hostWidth })).toBe('wide');
    expect(snapPanelWidth({ px: 1100, hostWidth })).toBe('wide');
  });

  it('settles on full within 40px of the host width', () => {
    expect(snapPanelWidth({ px: hostWidth - 39, hostWidth })).toBe('full');
    expect(snapPanelWidth({ px: hostWidth, hostWidth })).toBe('full');
    expect(snapPanelWidth({ px: hostWidth - 40, hostWidth })).toBe('wide');
  });
});

describe('stepPanelWidth', () => {
  it('steps sheet ↔ wide ↔ full and stops at the ends', () => {
    expect(stepPanelWidth('sheet', 1)).toBe('wide');
    expect(stepPanelWidth('wide', 1)).toBe('full');
    expect(stepPanelWidth('full', 1)).toBe('full');
    expect(stepPanelWidth('full', -1)).toBe('wide');
    expect(stepPanelWidth('wide', -1)).toBe('sheet');
    expect(stepPanelWidth('sheet', -1)).toBe('sheet');
  });
});

describe('clampDragWidth', () => {
  it('never goes under the minimum nor past the host', () => {
    expect(clampDragWidth(100, 1600)).toBe(MIN_DRAG_PX);
    expect(clampDragWidth(5000, 1600)).toBe(1600);
    expect(clampDragWidth(812.4, 1600)).toBe(812);
  });
});
