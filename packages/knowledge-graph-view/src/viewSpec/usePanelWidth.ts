/**
 * The room the World leaves for what stands over its ground: how much of it the open side panel covers, as `--aw-panel` (px) for the
 * session's bar beside it. Written to the page's canvas when there is one (its bar is the World's sibling there), else to the shell. The real width: a person drags it.
 * Where the World has no width left for a bar beside it, whatever the window's, the same element says so (`data-panel-fills`); where
 * all the bar's words fit, it says that (`data-bar-words`), with the panel shut too: a chat docked beside the World takes some of its width.
 */
import { useLayoutEffect, useRef, type RefObject } from 'react';

export const PANEL_WIDTH = '--aw-panel';
/** The narrowest place a bar beside the panel can be used in, px: a small phone's whole width. */
export const LEAST_BESIDE = 360;
/** The bar with every one of its words, in the longest of the languages, px. */
export const BAR_WORDS = 1040;
/** What a bar inside the shell keeps clear at its sides, px (`.aw-tools`, `worldHud.css`). */
export const SHELL_BAR_MARGIN = 120;

const shellOf = (panel: HTMLElement | null): HTMLElement | null => panel?.closest<HTMLElement>('.aw-shell') ?? null;
const roomOf = (panel: HTMLElement | null): HTMLElement | null => panel?.closest<HTMLElement>('[data-canvas-shell]') ?? shellOf(panel);

function write(room: HTMLElement | null, panel: HTMLElement, open: boolean): void {
    if (!room) return;
    const shell = shellOf(panel), covered = open ? panel.offsetWidth : 0, left = (shell?.offsetWidth ?? 0) - covered;
    if (open) room.style.setProperty(PANEL_WIDTH, `${covered}px`);
    else room.style.removeProperty(PANEL_WIDTH);
    room.toggleAttribute('data-panel-fills', open && left + covered > 0 && left < LEAST_BESIDE);
    room.toggleAttribute('data-bar-words', left - (room === shell ? SHELL_BAR_MARGIN : 0) >= BAR_WORDS);
}

function clear(room: HTMLElement | null): void {
    room?.style.removeProperty(PANEL_WIDTH);
    room?.removeAttribute('data-panel-fills');
    room?.removeAttribute('data-bar-words');
}

export function usePanelWidth(panel: RefObject<HTMLElement | null>, open: boolean): void {
    const room = useRef<HTMLElement | null>(null);
    // Looked up at every render: the one World goes from one page's canvas to another's with its panel open.
    useLayoutEffect(() => {
        const el = panel.current, at = roomOf(el);
        if (room.current === at) return;
        clear(room.current);
        room.current = at;
        if (el) write(at, el, open);
    });
    useLayoutEffect(() => {
        const el = panel.current;
        if (!el) return undefined;
        write(room.current, el, open);
        const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(() => write(room.current, el, open));
        if (open) observer?.observe(el);
        // The World's own width too: a chat docked beside it takes some of it, and the panel keeps its width.
        const shell = shellOf(el);
        if (shell) observer?.observe(shell);
        return () => observer?.disconnect();
    }, [panel, open]);
    useLayoutEffect(() => () => { clear(room.current); room.current = null; }, []);
}
