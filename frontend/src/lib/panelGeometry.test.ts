import { describe, expect, it } from 'vitest';
import {
  anchoredPanelWidth,
  clampDragWidth,
  isPanelAnchored,
  MIN_DRAG_PX,
  snapPanelWidth,
  stepPanelWidth,
} from './panelGeometry';

describe('snapPanelWidth — the drag releases onto one of three names, never a fourth', () => {
  const hostWidth = 1600;

  it('settles on sheet below 760px', () => {
    expect(snapPanelWidth({ px: 400, hostWidth, anchored: false })).toBe('sheet');
    expect(snapPanelWidth({ px: 759, hostWidth, anchored: true })).toBe('sheet');
  });

  it('settles on wide from 760px up', () => {
    expect(snapPanelWidth({ px: 760, hostWidth, anchored: false })).toBe('wide');
    expect(snapPanelWidth({ px: 1100, hostWidth, anchored: false })).toBe('wide');
  });

  it('settles on full within 40px of the host width when not anchored', () => {
    expect(snapPanelWidth({ px: hostWidth - 39, hostWidth, anchored: false })).toBe('full');
    expect(snapPanelWidth({ px: hostWidth, hostWidth, anchored: false })).toBe('full');
    expect(snapPanelWidth({ px: hostWidth - 40, hostWidth, anchored: false })).toBe('wide');
  });

  it('never settles on full while anchored beside the Brain — wide already takes the rest of the stage', () => {
    expect(snapPanelWidth({ px: hostWidth, hostWidth, anchored: true })).toBe('wide');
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
  it('never goes under the minimum nor past the room the host leaves', () => {
    expect(clampDragWidth(100, 1600)).toBe(MIN_DRAG_PX);
    expect(clampDragWidth(5000, 1600)).toBe(1600);
    expect(clampDragWidth(5000, 1600, 400)).toBe(1200);
    expect(clampDragWidth(812.4, 1600)).toBe(812);
  });
});

describe('isPanelAnchored', () => {
  const base = { anchorStart: '330px', width: 'wide', wideViewport: true };

  it('anchors a named, non-full width on a desktop when given somewhere to sit', () => {
    expect(isPanelAnchored(base)).toBe(true);
    expect(isPanelAnchored({ ...base, width: 'sheet' })).toBe(true);
  });

  it.each([
    ['no anchor', { ...base, anchorStart: undefined }],
    ['an empty anchor', { ...base, anchorStart: '' }],
    ['full, which covers the dock', { ...base, width: 'full' }],
    ['a phone', { ...base, wideViewport: false }],
    ['a raw CSS width (an unported surface)', { ...base, width: '420px' }],
  ])('does not anchor with %s', (_name, input) => {
    expect(isPanelAnchored(input)).toBe(false);
  });
});

describe('anchoredPanelWidth', () => {
  it('caps the sheet and gives wide the rest of the stage', () => {
    expect(anchoredPanelWidth('sheet', '330px')).toBe('min(560px, calc(100% - 330px))');
    expect(anchoredPanelWidth('wide', '330px')).toBe('calc(100% - 330px)');
  });
});
