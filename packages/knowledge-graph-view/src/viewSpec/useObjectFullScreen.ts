/**
 * The object panel's full screen (mockup 3430): a dialog over everything. While it is open it is ONE layer of the host's
 * Escape stack (`pushEscapeLayer`, the same stack the web app's panels and modals use), so Esc leaves full screen first and a
 * layer opened over it (a confirm, a menu) peels before it. Focus moves into the dialog when it opens, so the stage's own Esc
 * (which stands down inside a dialog) never takes the key. Leaving full screen (Esc or its X) gives focus back to Full screen;
 * the panel closing while full screen is open moves no focus.
 */
import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';
import { pushEscapeLayer } from '@builderforce/stage3d/kit';

export interface ObjectFullScreen {
    full: boolean;
    open(): void;
    close(): void;
    /** The full-screen dialog: focused while it is open. */
    dialog: RefObject<HTMLDivElement | null>;
    /** The Full screen button: focus returns here when the person leaves full screen. */
    trigger: RefObject<HTMLButtonElement | null>;
}

export function useObjectFullScreen(): ObjectFullScreen {
    const [full, setFull] = useState(false);
    const dialog = useRef<HTMLDivElement | null>(null);
    const trigger = useRef<HTMLButtonElement | null>(null);
    /** Set by a person leaving full screen: the next render puts focus back on Full screen. */
    const restore = useRef(false);
    const open = useCallback(() => setFull(true), []);
    const close = useCallback(() => { restore.current = true; setFull(false); }, []);
    useEffect(() => {
        if (!full) {
            if (restore.current) { restore.current = false; trigger.current?.focus(); }
            return undefined;
        }
        dialog.current?.focus();
        return pushEscapeLayer(close);
    }, [full, close]);
    return { full, open, close, dialog, trigger };
}
