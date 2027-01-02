/**
 * How much of the World its open side panel covers, as `--aw-panel` (px) for what stands over the ground beside it: the session's
 * bar. Written to the page's canvas when there is one (its bar is the World's sibling there), else to the shell. The real width: a person drags it.
 */
import { useLayoutEffect, useRef, type RefObject } from 'react';

export const PANEL_WIDTH = '--aw-panel';

const roomOf = (panel: HTMLElement | null): HTMLElement | null =>
    panel?.closest<HTMLElement>('[data-canvas-shell]') ?? panel?.closest<HTMLElement>('.aw-shell') ?? null;
const write = (room: HTMLElement | null, panel: HTMLElement) => room?.style.setProperty(PANEL_WIDTH, `${panel.offsetWidth}px`);

export function usePanelWidth(panel: RefObject<HTMLElement | null>, open: boolean): void {
    const room = useRef<HTMLElement | null>(null);
    // Looked up at every render: the one World goes from one page's canvas to another's with its panel open.
    useLayoutEffect(() => {
        const el = panel.current, at = open ? roomOf(el) : null;
        if (room.current === at) return;
        room.current?.style.removeProperty(PANEL_WIDTH);
        room.current = at;
        if (el) write(at, el);
    });
    useLayoutEffect(() => {
        const el = panel.current;
        if (!open || !el) return undefined;
        const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(() => write(room.current, el));
        observer?.observe(el);
        return () => observer?.disconnect();
    }, [panel, open]);
    useLayoutEffect(() => () => { room.current?.style.removeProperty(PANEL_WIDTH); room.current = null; }, []);
}
