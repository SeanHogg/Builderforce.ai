/**
 * The ONE owner of the keyboard focus around the World's side panel (the left panel, and the object or room panel in it).
 * Opening the panel unmounts the chevron that opened it, and a control can close with its menu: the browser then drops focus
 * on <body>. So the opener is noted while the opening renders (after the commit it is gone), focus lost on the way in lands on
 * the panel's own close button, and a closed panel gives focus back to its opener. Focus that is somewhere else is left alone.
 */
import { useCallback, useEffect, useLayoutEffect, useRef, type RefObject } from 'react';

const DRAWER = '[data-testid="agent-world-drawer"]';
/** The panel's own toggle, whatever it shows: the chevron while closed, its close button while open. */
const TOGGLE = ['chevron', 'close', 'object-close', 'place-close'].map((id) => `${DRAWER} [data-testid="agent-world-${id}"]`).join(', ');

export interface PanelFocus {
    /** Opened by someone since the World mounted (not simply open from the start). */
    opened(): boolean;
    /** The next close gives focus back to the opener from wherever focus is (Escape in the prompt). */
    leave(): void;
}

const focused = (): HTMLElement | null =>
    typeof document !== 'undefined' && document.activeElement instanceof HTMLElement && document.activeElement !== document.body ? document.activeElement : null;

/** Focuses the first of `targets` that takes it: one gone, or hidden in a closed menu, does not. */
function focusFirst(targets: readonly (HTMLElement | null | undefined)[]): void {
    for (const target of targets) {
        if (!target?.isConnected) continue;
        target.focus({ preventScroll: true });
        if (document.activeElement === target) return;
    }
}

export function usePanelFocus(shell: RefObject<HTMLElement | null>, open: boolean): PanelFocus {
    const was = useRef(open);
    const opened = useRef(false);
    const leaving = useRef(false);
    /** Who had focus as it opened, and the menu button over it when that was a menu's item. */
    const opener = useRef<readonly (HTMLElement | null | undefined)[]>([]);
    /** Focus was in the panel as it closed. */
    const inside = useRef(false);
    if (was.current !== open) {
        was.current = open;
        opened.current = open;
        const active = focused();
        if (open) opener.current = [active, active?.closest('details')?.querySelector('summary')];
        else inside.current = !!active && !!shell.current?.querySelector(DRAWER)?.contains(active);
    }
    const shown = useRef(open);
    useLayoutEffect(() => {
        if (shown.current === open) return;
        shown.current = open;
        // What is open behind the panel in front is hidden, its close button with it.
        const toggle = [...shell.current?.querySelectorAll<HTMLElement>(TOGGLE) ?? []].find((el) => !el.closest('[hidden]'));
        if (open) {
            leaving.current = false;
            if (opener.current[0] && !focused()) focusFirst([toggle]);
            return;
        }
        // The chevron that opened it was unmounted: the new one stands for it.
        if (leaving.current || (inside.current && !focused())) focusFirst([...opener.current, opener.current[0] || !focused() ? toggle : null]);
        leaving.current = false;
        opener.current = [];
    }, [open, shell]);
    const disarm = useRef<(() => void) | null>(null);
    // A host may decline the close: the request is over with the next key, or once focus moves.
    const leave = useCallback(() => {
        disarm.current?.();
        leaving.current = true;
        const end = () => {
            leaving.current = false;
            disarm.current = null;
            for (const type of ['keydown', 'focusin']) window.removeEventListener(type, end, true);
        };
        disarm.current = end;
        for (const type of ['keydown', 'focusin']) window.addEventListener(type, end, true);
    }, []);
    useEffect(() => () => disarm.current?.(), []);
    return { opened: useCallback(() => opened.current, []), leave };
}
