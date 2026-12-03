import type { KeyboardEvent, PointerEvent } from 'react';
import { renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { usePanelGrip } from './usePanelGrip';

/** A drawer whose measured width follows what the grip wrote to its style, as a browser would. */
function drawerAt(widthPx: number): HTMLDivElement {
  const drawer = document.createElement('div');
  drawer.style.width = 'var(--panel-width-wide)';
  drawer.getBoundingClientRect = () => {
    const live = /^(\d+)px$/.exec(drawer.style.width);
    const width = live ? Number(live[1]) : widthPx;
    return { left: 0, right: width, width, top: 0, bottom: 0, height: 0, x: 0, y: 0, toJSON: () => ({}) } as DOMRect;
  };
  return drawer;
}

const pointer = (clientX: number) => ({
  button: 0, pointerId: 1, clientX, currentTarget: { setPointerCapture: () => {} },
}) as unknown as PointerEvent<HTMLElement>;

const key = (name: string) => ({ key: name, preventDefault: vi.fn() }) as unknown as KeyboardEvent<HTMLElement>;

function setup(overrides: { anchored?: boolean; value?: 'sheet' | 'wide' | 'full'; widthPx?: number } = {}) {
  const drawer = drawerAt(overrides.widthPx ?? 680);
  const onChange = vi.fn();
  const { result } = renderHook(() => usePanelGrip({
    drawerRef: { current: drawer },
    edge: 'right',
    anchored: overrides.anchored ?? true,
    value: overrides.value ?? 'wide',
    onChange,
  }));
  return { grip: result.current, drawer, onChange };
}

describe('usePanelGrip', () => {
  it('commits the snapped width when the grip is dragged', () => {
    const { grip, drawer, onChange } = setup({ widthPx: 500, value: 'sheet' });
    grip.onPointerDown(pointer(500));
    grip.onPointerMove(pointer(900));
    expect(drawer.style.width).toBe('900px');
    grip.onPointerUp(pointer(900));
    expect(onChange).toHaveBeenCalledWith('wide');
    // The drawer's own style is handed back for React to own again.
    expect(drawer.style.width).toBe('var(--panel-width-wide)');
    expect(drawer.dataset.dragging).toBeUndefined();
  });

  it('regression: a click without a move does not overwrite the saved width', () => {
    // An anchored `wide` panel rendered at 680px would snap to `sheet` if the click committed.
    const { grip, drawer, onChange } = setup({ widthPx: 680, value: 'wide' });
    grip.onPointerDown(pointer(680));
    grip.onPointerUp(pointer(680));
    expect(onChange).not.toHaveBeenCalled();
    expect(drawer.style.width).toBe('var(--panel-width-wide)');
    expect(drawer.dataset.dragging).toBeUndefined();
  });

  it('regression: jitter within the click slop is still a click', () => {
    const { grip, onChange } = setup({ widthPx: 680, value: 'wide' });
    grip.onPointerDown(pointer(680));
    grip.onPointerMove(pointer(682));
    grip.onPointerUp(pointer(682));
    expect(onChange).not.toHaveBeenCalled();
  });

  it('a cancelled drag commits nothing', () => {
    const { grip, onChange } = setup({ widthPx: 500, value: 'sheet' });
    grip.onPointerDown(pointer(500));
    grip.onPointerMove(pointer(900));
    grip.onPointerCancel(pointer(900));
    expect(onChange).not.toHaveBeenCalled();
  });

  it('steps sheet, wide, full with the arrow keys', () => {
    const wide = setup({ value: 'wide' });
    // Grip on the right edge: ArrowRight widens, ArrowLeft narrows.
    wide.grip.onKeyDown(key('ArrowRight'));
    expect(wide.onChange).toHaveBeenLastCalledWith('full');
    wide.grip.onKeyDown(key('ArrowLeft'));
    expect(wide.onChange).toHaveBeenLastCalledWith('sheet');

    const full = setup({ value: 'full' });
    full.grip.onKeyDown(key('ArrowRight'));
    expect(full.onChange).not.toHaveBeenCalled();
  });

  it('ignores other keys', () => {
    const { grip, onChange } = setup();
    const event = key('Enter');
    grip.onKeyDown(event);
    expect(onChange).not.toHaveBeenCalled();
    expect(event.preventDefault).not.toHaveBeenCalled();
  });
});
