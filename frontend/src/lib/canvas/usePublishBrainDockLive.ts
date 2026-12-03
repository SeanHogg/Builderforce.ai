// No `'use client'`: exports a hook, not a component (the `domainExtras.tsx` rule).

import { useEffect, useRef, type RefObject } from 'react';
import { useBoardOnScreen } from './BoardOnScreenContext';
import { publishBrainDockLive, type BrainDockLive } from './panelDockLink';

/**
 * Tell a destination panel where this dock's right edge is, so it can open BESIDE the
 * Brain instead of over it (`lib/canvas/panelDockLink`).
 *
 * - Only the board ON SCREEN publishes. `CanvasStage` keeps boards mounted behind the
 *   visible one; a hidden board's dock must not be the one the panel anchors to.
 * - It is re-measured whenever the dock, or the box it sits in, changes size — the rail
 *   collapse (Ctrl+B) and a dock drag move the right edge without a window resize — and
 *   on window resize.
 * - A measured right of 0 is a dock that is not laid out (a hidden board, `display:none`);
 *   it is withdrawn rather than published as `width`, which ignores the rail's offset.
 *
 * Withdrawn when the dock goes away or its board leaves the screen.
 */
export function usePublishBrainDockLive(
  dockRef: RefObject<HTMLElement | null>,
  side: BrainDockLive['side'],
  width: number,
): void {
  const owner = useRef(Symbol('brain-dock')).current;
  const onScreen = useBoardOnScreen();

  useEffect(() => {
    const dock = dockRef.current;
    if (!onScreen || !dock) {
      publishBrainDockLive(owner, null);
      return undefined;
    }
    const publish = () => {
      const right = dock.getBoundingClientRect().right;
      publishBrainDockLive(owner, right > 0 ? { side, width, right } : null);
    };
    publish();
    window.addEventListener('resize', publish);
    const observer = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(publish) : null;
    if (observer) {
      observer.observe(dock);
      const box = dock.offsetParent ?? dock.parentElement;
      if (box) observer.observe(box);
    }
    return () => {
      window.removeEventListener('resize', publish);
      observer?.disconnect();
    };
  }, [dockRef, onScreen, owner, side, width]);

  useEffect(() => () => publishBrainDockLive(owner, null), [owner]);
}
