// No `'use client'`: exports a hook, not a component (the `domainExtras.tsx` rule).

import { useCallback, useRef, type KeyboardEvent, type PointerEvent, type RefObject } from 'react';
import { clampDragWidth, snapPanelWidth, stepPanelWidth, type NamedPanelWidth } from '@/lib/panelGeometry';

/** Which edge of the drawer the grip sits on — the edge that faces the stage. */
export type PanelGripEdge = 'left' | 'right';

export interface PanelGripProps {
  role: 'separator';
  'aria-orientation': 'vertical';
  tabIndex: 0;
  onPointerDown: (event: PointerEvent<HTMLElement>) => void;
  onPointerMove: (event: PointerEvent<HTMLElement>) => void;
  onPointerUp: (event: PointerEvent<HTMLElement>) => void;
  onPointerCancel: (event: PointerEvent<HTMLElement>) => void;
  onKeyDown: (event: KeyboardEvent<HTMLElement>) => void;
}

/** Travel under which a press on the grip is a click, not a drag. */
const CLICK_SLOP_PX = 3;

interface Drag {
  left: number;
  right: number;
  previousWidth: string;
  startX: number;
  /** True once the pointer travelled past `CLICK_SLOP_PX` — a bare click or tap never has. */
  moved: boolean;
}

/**
 * The panel's resize grip (design `#pGrip`): drag the edge and the width follows the
 * pointer LIVE, then SNAPS to one of the three named widths on release — never a
 * fourth. The arrow keys step sheet ↔ wide ↔ full for anyone not holding a pointer.
 *
 * The live width is written to the drawer's own style for the length of the drag (no
 * React state per pointer-move) and handed back before the snapped choice is applied,
 * so React's idea of the style is never out from under it. The choice goes out through
 * `onChange` — the caller's `usePanelWidth.chooseWidth`, i.e. the ONE width store.
 */
export function usePanelGrip({ drawerRef, edge, anchored, value, onChange }: {
  drawerRef: RefObject<HTMLElement | null>;
  edge: PanelGripEdge;
  anchored: boolean;
  value: NamedPanelWidth;
  onChange: (next: NamedPanelWidth) => void;
}): PanelGripProps {
  const drag = useRef<Drag | null>(null);

  const onPointerDown = useCallback((event: PointerEvent<HTMLElement>) => {
    const drawer = drawerRef.current;
    if (!drawer || event.button !== 0) return;
    event.currentTarget.setPointerCapture?.(event.pointerId);
    const rect = drawer.getBoundingClientRect();
    drag.current = { left: rect.left, right: rect.right, previousWidth: drawer.style.width, startX: event.clientX, moved: false };
    drawer.dataset.dragging = 'true';
  }, [drawerRef]);

  const onPointerMove = useCallback((event: PointerEvent<HTMLElement>) => {
    const drawer = drawerRef.current;
    const started = drag.current;
    if (!drawer || !started) return;
    if (Math.abs(event.clientX - started.startX) > CLICK_SLOP_PX) started.moved = true;
    if (!started.moved) return;
    const raw = edge === 'right' ? event.clientX - started.left : started.right - event.clientX;
    drawer.style.width = `${clampDragWidth(raw, window.innerWidth, anchored ? started.left : 0)}px`;
  }, [anchored, drawerRef, edge]);

  const finish = useCallback((commit: boolean) => {
    const drawer = drawerRef.current;
    const started = drag.current;
    drag.current = null;
    if (!drawer || !started) return;
    const px = drawer.getBoundingClientRect().width;
    drawer.style.width = started.previousWidth;
    delete drawer.dataset.dragging;
    if (commit && started.moved) onChange(snapPanelWidth({ px, hostWidth: window.innerWidth, anchored }));
  }, [anchored, drawerRef, onChange]);

  const onKeyDown = useCallback((event: KeyboardEvent<HTMLElement>) => {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    event.preventDefault();
    // The grip is on the edge facing the stage, so "toward the stage" is wider on a
    // right-docked panel (grip on its left) and on an anchored one (grip on its right):
    // ArrowLeft widens the first, ArrowRight the second.
    const widens = edge === 'left' ? 'ArrowLeft' : 'ArrowRight';
    const next = stepPanelWidth(value, event.key === widens ? 1 : -1);
    if (next !== value) onChange(next);
  }, [edge, onChange, value]);

  return {
    role: 'separator',
    'aria-orientation': 'vertical',
    tabIndex: 0,
    onPointerDown,
    onPointerMove,
    onPointerUp: () => finish(true),
    onPointerCancel: () => finish(false),
    onKeyDown,
  };
}
