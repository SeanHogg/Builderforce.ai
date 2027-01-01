/**
 * Session details (its name, its phase and what is next): the host's node in the World's left panel, opened from the session's
 * name in the header. What a person opens next takes the panel over, so it closes for it.
 */
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import type { ObjectViewModel } from './objectViewModel';

export interface WorldSession {
    /** The name a person reads. */
    name: string;
    /** Absent ⇒ the name only says where you are. */
    details?: ReactNode;
    /** Undo, redo, play, present and the Tools menu, drawn at the stage's bottom centre. Absent ⇒ the host draws them over the World itself. */
    tools?: ReactNode;
}

export function useSessionDetails(session: WorldSession | undefined, title: string, openedTitle: string | undefined) {
    const [open, setOpen] = useState(false);
    const close = useCallback(() => setOpen(false), []);
    useEffect(() => { if (openedTitle) setOpen(false); }, [openedTitle]);
    const details = session?.details;
    const view: ObjectViewModel | undefined = open && details != null ? { title, chromeless: true, running: false, onClose: close, body: details } : undefined;
    return { view, close, toggle: details != null ? () => setOpen(now => !now) : undefined };
}
