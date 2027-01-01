/**
 * How much of the World its open side panel covers, as `--aw-panel` (px) for what stands over the ground beside it: the session's
 * bar. Written to the page's canvas when there is one (its bar is the World's sibling there), else to the shell. The real width: a person drags it.
 */
import { useLayoutEffect, type RefObject } from 'react';

export const PANEL_WIDTH = '--aw-panel';

export function usePanelWidth(panel: RefObject<HTMLElement | null>, open: boolean): void {
    useLayoutEffect(() => {
        const el = panel.current;
        const room = el?.closest<HTMLElement>('[data-canvas-shell]') ?? el?.closest<HTMLElement>('.aw-shell');
        if (!open || !el || !room) return undefined;
        const publish = () => room.style.setProperty(PANEL_WIDTH, `${el.offsetWidth}px`);
        publish();
        const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(publish);
        observer?.observe(el);
        return () => { observer?.disconnect(); room.style.removeProperty(PANEL_WIDTH); };
    }, [panel, open]);
}
