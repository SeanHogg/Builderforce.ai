import { useCallback, useEffect, useRef } from 'react';
import { useCanvasFlowRefs } from '../canvasBoardSlices';

/** What ends a reveal: from here on the board is where the person puts it. */
const ACTS = ['pointerdown', 'wheel', 'keydown'] as const;
const nothing = () => undefined;

/**
 * Put one card in view and keep it there while the board takes its size: revealed from the World, the board is laid over the side
 * panel only after this call, so a card framed for the size it had would be cut off or out of the pane. Ends at the person's next
 * act, at the next reveal, when `endReveal` says so, and with the canvas it belongs to.
 *
 * A reveal can close the panel it was asked from, and the browser then drops the keyboard to the page: the card takes the focus,
 * or the board while the card is not drawn. Focus that is anywhere else is left there.
 */
export function useRevealCard() {
  const { flowRef, flowWrapRef } = useCanvasFlowRefs();
  const endRef = useRef<() => void>(nothing);
  const endReveal = useCallback(() => {
    const end = endRef.current;
    endRef.current = nothing;
    end();
  }, []);
  useEffect(() => endReveal, [endReveal]);

  const revealCard = useCallback((id: string) => {
    endReveal();
    const board = flowWrapRef.current?.querySelector<HTMLElement>('.react-flow');
    const askedFrom = document.activeElement;
    const keepFocus = () => {
      if (!board?.isConnected || !askedFrom || askedFrom.isConnected || document.activeElement !== document.body) return;
      // Every card is a focus stop of the board's own; one out of the pane is not drawn.
      const card = [...board.querySelectorAll<HTMLElement>('.react-flow__node')].find((node) => node.dataset.id === id);
      card?.focus({ preventScroll: true });
      if (card && document.activeElement === card) return;
      const frame = board.closest<HTMLElement>('[data-in-panel]') ?? board;
      frame.tabIndex = -1;
      frame.focus({ preventScroll: true });
    };
    const frame = () => { void Promise.resolve(flowRef.current?.fitView({ nodes: [{ id }], padding: .35, maxZoom: 1.1, duration: 320 })).then(keepFocus); };
    frame();
    if (!board) return;
    const sizeOf = () => `${board.clientWidth}x${board.clientHeight}`;
    let size = sizeOf();
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(() => {
      if (sizeOf() === size || board.clientWidth === 0) return;
      size = sizeOf();
      frame();
    });
    observer?.observe(board);
    for (const act of ACTS) window.addEventListener(act, endReveal, true);
    endRef.current = () => {
      observer?.disconnect();
      for (const act of ACTS) window.removeEventListener(act, endReveal, true);
      // An act before the card was framed starts from the card, not from the top of the page.
      keepFocus();
    };
  }, [endReveal, flowRef, flowWrapRef]);
  return { revealCard, endReveal };
}
