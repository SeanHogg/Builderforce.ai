// No 'use client' directive: this hook is only ever imported from `CanvasComposer.tsx`, already inside the `CreationCanvas` client
// boundary (the same reasoning as `useChromeSpace.ts`).
import { useCallback, useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent } from 'react';
import { observeResizeOnAnimationFrame } from '@/lib/observeResize';
import { readLocalJson, removeLocal, writeLocalReported } from '@/lib/storage';

export interface PanelDragOffset { x: number; y: number; }

const OLD_PREFIX = 'builderforce:create:panelOffset:';
/** Numbered by the layout an offset was made in: one made in an older layout means nothing in this one, and is removed when it is met. */
const STORAGE_PREFIX = `${OLD_PREFIX}2:`;
/** The cards that could be dragged in the older layout. */
const OLD_PANELS = ['composer', 'commandBar'];
const KEY_NUDGE_PX = 16;
const ZERO: PanelDragOffset = { x: 0, y: 0 };

function forgetOldOffsets(): void {
  for (const panel of OLD_PANELS) removeLocal(OLD_PREFIX + panel);
}

function readOffset(panelId: string): PanelDragOffset {
  const kept = readLocalJson<Partial<PanelDragOffset>>(STORAGE_PREFIX + panelId);
  return typeof kept?.x === 'number' && typeof kept.y === 'number' ? { x: kept.x, y: kept.y } : ZERO;
}

/** An offset that could not be kept is reported by the storage adapter; the drag itself never fails for it. */
function writeOffset(panelId: string, offset: PanelDragOffset): void {
  if (offset.x === 0 && offset.y === 0) removeLocal(STORAGE_PREFIX + panelId);
  else writeLocalReported(STORAGE_PREFIX + panelId, JSON.stringify(offset));
}

interface Box { left: number; top: number; right: number; bottom: number }

/** As near to `wish` as keeps `card` (where its own CSS puts it) inside `room`. A card with no room in one direction does not move in it. */
export function clampOffset(wish: PanelDragOffset, card: Box, room: Box): PanelDragOffset {
  const within = (value: number, min: number, max: number) => (min > max ? 0 : Math.min(Math.max(value, min), max));
  return {
    x: within(wish.x, room.left - card.left, room.right - card.right),
    y: within(wish.y, room.top - card.top, room.bottom - card.bottom),
  };
}

/** What a docked chat leaves of the card's containing block. */
function roomOf(parent: HTMLElement): Box {
  const { left, top, right, bottom } = parent.getBoundingClientRect(), style = getComputedStyle(parent);
  const docked = (side: 'left' | 'right') => Number.parseFloat(style.getPropertyValue(`--brain-dock-${side}`)) || 0;
  return { left: left + docked('left'), top, right: right - docked('right'), bottom };
}

/**
 * Lets one piece of floating chrome be dragged off the position its own CSS computes, by
 * a handle it renders itself (`PanelDragHandle`).
 *
 * The offset is applied through the standalone `translate` CSS property rather than
 * `transform`, so a card centred with `transform:translateX(-50%)` keeps that centring as its baseline and a drag only ever
 * moves it FROM there; the two properties compose instead of one overwriting the other.
 *
 * Remembered per browser and per panel. What is remembered is where the person wanted it; what is applied is that, kept inside the
 * room there is now: on load, when the page or the card changes size, and when a chat docks. Not `enabled` (a phone, the World): it
 * stands where its CSS puts it.
 */
export function usePanelDragOffset(panelId: string, enabled: boolean) {
  const [wish, setWish] = useState<PanelDragOffset>(() => readOffset(panelId));
  const [offset, setOffset] = useState<PanelDragOffset>(ZERO);
  const elementRef = useRef<HTMLElement | null>(null);
  const applied = useRef(ZERO);
  const held = useRef<{ pointerId: number; startX: number; startY: number; origin: PanelDragOffset } | null>(null);

  useLayoutEffect(forgetOldOffsets, []);

  /** `wish` as the room has it now; the card's own place is where it is without what is applied to it. */
  const fitted = useCallback((next: PanelDragOffset): PanelDragOffset => {
    const el = elementRef.current, parent = el?.offsetParent;
    if (!el || !(parent instanceof HTMLElement)) return ZERO;
    const { x, y } = applied.current, rect = el.getBoundingClientRect();
    return clampOffset(next, { left: rect.left - x, top: rect.top - y, right: rect.right - x, bottom: rect.bottom - y }, roomOf(parent));
  }, []);
  const apply = useCallback((next: PanelDragOffset) => {
    const { x, y } = applied.current;
    if (next.x === x && next.y === y) return;
    applied.current = next;
    setOffset(next);
  }, []);

  useLayoutEffect(() => {
    const fit = () => apply(enabled ? fitted(wish) : ZERO);
    fit();
    const el = elementRef.current, parent = el?.offsetParent;
    if (!enabled || !el || !parent || (wish.x === 0 && wish.y === 0)) return undefined;
    const stop = typeof ResizeObserver === 'undefined' ? undefined : observeResizeOnAnimationFrame([el, parent], fit);
    // A chat that docks is told by the shell's own style (`CanvasShell`), and changes the size of nothing here.
    const shell = el.closest('[data-canvas-shell]');
    const docking = shell && new MutationObserver(fit);
    docking?.observe(shell!, { attributes: true, attributeFilter: ['style'] });
    return () => { stop?.(); docking?.disconnect(); };
  }, [apply, enabled, fitted, wish]);

  /** Moves it, as far as there is room, and remembers that. */
  const move = useCallback((next: PanelDragOffset) => { setWish(next); writeOffset(panelId, next); }, [panelId]);

  const startDrag = useCallback((event: PointerEvent<HTMLButtonElement>) => {
    if (!enabled || event.button !== 0) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    held.current = { pointerId: event.pointerId, startX: event.clientX, startY: event.clientY, origin: applied.current };
  }, [enabled]);

  const moveDrag = useCallback((event: PointerEvent<HTMLButtonElement>) => {
    const now = held.current;
    if (!now || event.pointerId !== now.pointerId) return;
    apply(fitted({ x: now.origin.x + (event.clientX - now.startX), y: now.origin.y + (event.clientY - now.startY) }));
  }, [apply, fitted]);

  const endDrag = useCallback((event: PointerEvent<HTMLButtonElement>) => {
    const now = held.current;
    if (!now || event.pointerId !== now.pointerId) return;
    held.current = null;
    event.currentTarget.releasePointerCapture?.(event.pointerId);
    move(applied.current);
  }, [move]);

  const nudge = useCallback((event: KeyboardEvent<HTMLButtonElement>) => {
    const deltas: Partial<Record<string, PanelDragOffset>> = {
      ArrowLeft: { x: -KEY_NUDGE_PX, y: 0 },
      ArrowRight: { x: KEY_NUDGE_PX, y: 0 },
      ArrowUp: { x: 0, y: -KEY_NUDGE_PX },
      ArrowDown: { x: 0, y: KEY_NUDGE_PX },
    };
    const delta = deltas[event.key];
    if (!enabled || !delta) return;
    event.preventDefault();
    move(fitted({ x: applied.current.x + delta.x, y: applied.current.y + delta.y }));
  }, [enabled, fitted, move]);

  const reset = useCallback(() => move(ZERO), [move]);

  const isMoved = offset.x !== 0 || offset.y !== 0;
  const style: CSSProperties | undefined = isMoved ? ({ translate: `${offset.x}px ${offset.y}px` } as CSSProperties) : undefined;

  return {
    elementRef,
    style,
    isMoved,
    handleProps: {
      onPointerDown: startDrag,
      onPointerMove: moveDrag,
      onPointerUp: endDrag,
      onPointerCancel: endDrag,
      onKeyDown: nudge,
      onDoubleClick: reset,
    },
  };
}
