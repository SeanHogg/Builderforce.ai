/**
 * Where the keyboard goes when an object's control goes away while it has the focus: to that object's badge, or to the stage when
 * the badge has no room, never to the top of the page. The badges and the field's grips stand in separate overlay roots
 * (`useOverlayRoot`) of one stage, so the badge is looked for beside this root, not in it.
 */

import { useEffect, useRef, type FocusEvent, type RefObject } from 'react';

/** Focuses the object's badge on the next frame, once it is drawn. `lostOnly`: unless something else has taken the focus by then. */
export function focusBadge(near: Element | null, key: string, lostOnly = false): void {
    if (!near) return;
    const stage = near.closest('.aw-interaction')?.parentElement ?? near;
    requestAnimationFrame(() => {
        const doc = near.ownerDocument;
        const lost = () => !doc.activeElement || doc.activeElement === doc.body;
        if (lostOnly && !lost()) return;
        [...stage.querySelectorAll<HTMLElement>('[data-handle]')].find((el) => el.dataset.handle === key)?.focus({ preventScroll: true });
        if (lost()) stage.querySelector('canvas')?.focus({ preventScroll: true });
    });
}

/** The object a control belongs to: the action bar names it, and so does each grip. */
function objectOf(control: HTMLElement): string | undefined {
    const { key, object, grip } = control.closest<HTMLElement>('[data-key], [data-object], [data-grip]')?.dataset ?? {};
    return key ?? object ?? grip;
}

/** For the element that holds the controls: while `away` takes them off the screen, a focus one of them had goes to its object. */
export function useFocusKept(box: RefObject<HTMLElement | null>, away: boolean): { onFocus(e: FocusEvent<HTMLElement>): void; onBlur(): void } {
    // React reports no blur for a control it removes itself, so what had the focus is still known here after it is gone.
    const held = useRef<HTMLElement | null>(null);
    useEffect(() => {
        const control = held.current;
        if (!control || control.isConnected) return;
        held.current = null;
        const key = away ? objectOf(control) : undefined;
        if (key) focusBadge(box.current, key, true);
    });
    return { onFocus: (e) => { held.current = e.target; }, onBlur: () => { held.current = null; } };
}
