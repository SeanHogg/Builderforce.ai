/**
 * Session details (its name, its phase and what is next): the host's node in the World's left panel, opened from the session's
 * name in the header. What a person opens next takes the panel over, so it closes for it.
 */
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import type { ObjectViewModel } from './objectViewModel';

/** Where the session's bar takes the World's Views menu. */
export interface WorldViewsPlace {
    /** What the World draws the menu into, for good: the bar shows and hides it. Null while it is not there yet. */
    mount: HTMLElement | null;
    /** Shows it. Absent while the bar itself is put away. */
    open?: () => void;
}

export interface WorldSession {
    /** The name a person reads. */
    name: string;
    /** Absent ⇒ the name only says where you are. */
    details?: ReactNode;
    /** The session's bar (add, map, connect, Tools, agents, views, undo, redo), drawn at the stage's bottom centre. Absent ⇒ the host draws it over the World itself. */
    tools?: ReactNode;
    /** The bar has the Views menu: the World fills it there, and has none on its right edge. Absent ⇒ it stands on the right edge. */
    views?: WorldViewsPlace;
    /** Its Share, in the shell's own header. Absent ⇒ a page has it in its own header. */
    share?: ReactNode;
}

export function useSessionDetails(session: WorldSession | undefined, title: string, openedTitle: string | undefined) {
    const [open, setOpen] = useState(false);
    const close = useCallback(() => setOpen(false), []);
    useEffect(() => { if (openedTitle) setOpen(false); }, [openedTitle]);
    const details = session?.details;
    const view: ObjectViewModel | undefined = open && details != null ? { title, chromeless: true, running: false, onClose: close, body: details } : undefined;
    return { view, close, toggle: details != null ? () => setOpen(now => !now) : undefined };
}
