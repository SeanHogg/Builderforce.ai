/*
 * No `'use client'`: a hook, imported only from inside the `CreationCanvas` client boundary.
 */
import { useEffect } from 'react';

/**
 * In the World's object panel: ONE above the World's own layer (`.worldHost`, z-index 7, `surfaces.module.css`) so the element
 * covers the panel's empty frame, and under every layer drawn over the World — the Brain launcher (16) and dock (17), the header
 * (20 / 22), the composer (21), the object picker (41) — and every app-level dialog, menu and toast. The canvas shell is no
 * stacking context, so a larger number here competes with the whole page: 10000 drew the board over the Brain and the modals.
 */
const PANEL_Z_INDEX = 8;
/** In the panel's explicit Full screen (`ObjectPanel` portals it to <body> at 9999, `.aw-objfull`): just above that dialog. */
const FULL_SCREEN_Z_INDEX = 10000;

/** What the element does while no slot is mounted: `hide` keeps it alive out of sight; `release` hands it back to its own CSS. */
export type SlotIdle = 'hide' | 'release';

/** The layer an element laid over `slot` takes: above the panel's Full screen dialog when the slot is in it, else the panel's. */
export function slotFollowZIndex(slot: Element): number {
  return slot.closest('[aria-modal="true"]') ? FULL_SCREEN_Z_INDEX : PANEL_Z_INDEX;
}

/** The inline style that lays an element exactly over `rect`. Pure, so the placement is pinned without a layout engine. */
export function slotFollowStyle(rect: Pick<DOMRect, 'left' | 'top' | 'width' | 'height'>, zIndex: number = PANEL_Z_INDEX): string {
  return `position:fixed;z-index:${zIndex};display:flex;left:${rect.left}px;top:${rect.top}px;width:${rect.width}px;height:${rect.height}px;`;
}

/**
 * Lays `element` over `slot` without ever moving it to another DOM parent: moving an `<iframe>` reloads its document, and a
 * re-parented React Flow tree loses nothing only because it never is. While a slot is mounted the element is `position: fixed`
 * over the slot's rect and follows it — event-driven, never a frame loop: the slot's size, any scroll or window resize, and the
 * end of the panel's slide-in. With no slot it is hidden (`hide`) or handed back to its own stylesheet (`release`).
 */
export function useFollowSlot(element: HTMLElement | null, slot: HTMLElement | null, idle: SlotIdle): void {
  useEffect(() => {
    if (!element) return undefined;
    if (!slot) {
      if (idle === 'hide') element.style.display = 'none';
      else element.style.cssText = '';
      return undefined;
    }
    let last = '';
    const zIndex = slotFollowZIndex(slot);
    const follow = () => {
      const rect = slot.getBoundingClientRect();
      const key = `${rect.left}|${rect.top}|${rect.width}|${rect.height}`;
      if (key === last) return;
      last = key;
      element.style.cssText = slotFollowStyle(rect, zIndex);
    };
    follow();
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(follow);
    observer?.observe(slot);
    window.addEventListener('resize', follow);
    window.addEventListener('scroll', follow, true);
    window.addEventListener('transitionend', follow, true);
    window.addEventListener('animationend', follow, true);
    return () => {
      observer?.disconnect();
      window.removeEventListener('resize', follow);
      window.removeEventListener('scroll', follow, true);
      window.removeEventListener('transitionend', follow, true);
      window.removeEventListener('animationend', follow, true);
    };
  }, [element, slot, idle]);
}
