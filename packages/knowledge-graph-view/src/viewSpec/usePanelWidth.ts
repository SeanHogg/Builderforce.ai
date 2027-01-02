/**
 * How much of the World its open side panel covers, as `--aw-panel` (px) for what stands over the ground beside it: the session's
 * bar. Written to the page's canvas when there is one (its bar is the World's sibling there), else to the shell. The real width: a person drags it.
 * Where the World has no width left for a bar beside it, whatever the window's, the same element says so (`data-panel-fills`).
 */
import { useLayoutEffect, useRef, type RefObject } from 'react';

export const PANEL_WIDTH = '--aw-panel';
/** The narrowest place a bar beside the panel can be used in, px: a small phone's whole width. */
export const LEAST_BESIDE = 360;

const shellOf = (panel: HTMLElement | null): HTMLElement | null => panel?.closest<HTMLElement>('.aw-shell') ?? null;
const roomOf = (panel: HTMLElement | null): HTMLElement | null => panel?.closest<HTMLElement>('[data-canvas-shell]') ?? shellOf(panel);

function write(room: HTMLElement | null, panel: HTMLElement): void {
    if (!room) return;
    const covered = panel.offsetWidth, all = shellOf(panel)?.offsetWidth ?? 0;
    room.style.setProperty(PANEL_WIDTH, `${covered}px`);
    room.toggleAttribute('data-panel-fills', all > 0 && all - covered < LEAST_BESIDE);
}

function clear(room: HTMLElement | null): void {
    room?.style.removeProperty(PANEL_WIDTH);
    room?.removeAttribute('data-panel-fills');
}

export function usePanelWidth(panel: RefObject<HTMLElement | null>, open: boolean): void {
    const room = useRef<HTMLElement | null>(null);
    // Looked up at every render: the one World goes from one page's canvas to another's with its panel open.
    useLayoutEffect(() => {
        const el = panel.current, at = open ? roomOf(el) : null;
        if (room.current === at) return;
        clear(room.current);
        room.current = at;
        if (el) write(at, el);
    });
    useLayoutEffect(() => {
        const el = panel.current;
        if (!open || !el) return undefined;
        const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(() => write(room.current, el));
        observer?.observe(el);
        // The World's own width too: a chat docked beside it takes some of it, and the panel keeps its width.
        const shell = shellOf(el);
        if (shell) observer?.observe(shell);
        return () => observer?.disconnect();
    }, [panel, open]);
    useLayoutEffect(() => () => { clear(room.current); room.current = null; }, []);
}
