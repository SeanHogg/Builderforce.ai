/**
 * THE ONE header over the World, the same component on every host (design `agent-world-systems.html`, `<header>`): one row with the
 * project menu, where you are, the saved dot, what needs you, the people, Share and Brain. Nothing else: everything that acts on the
 * World stands in the World (`WorldViewTools`, the bottom tools). Presentation only; a host passes its own project menu and parts.
 */
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { Icon } from '@builderforce/design-system/react';
import type { AgentWorldCopy } from './agentWorldTypes';
import { useDismiss } from './useDismiss';
import './worldHeader.css';

/** The Brain button: what it toggles, and whether the chat is on show. A host whose chat is not in this page leaves `shown` out. */
export interface WorldBrain { shown?: boolean; toggle(): void }

export interface WorldHeaderProps {
    copy: Pick<AgentWorldCopy, 'brain' | 'brainTitle' | 'headerMore'>;
    project: ReactNode;
    /** The location and what needs you (`WorldHeaderPlace`), or the element the World portals them into. */
    place?: ReactNode;
    /** The session's own parts (saved, people, share), each marked `data-header-part`. Absent ⇒ there is no session to say it about. */
    session?: ReactNode;
    brain?: WorldBrain | undefined;
}

/**
 * Saved, people and Share stand in the row; on a phone the same elements stand in one panel behind •••, so each is mounted once.
 * Share opens its own sheet over the page, so the panel closes for it.
 */
function SessionParts({ session, label }: { session: ReactNode; label: string }) {
    const box = useRef<HTMLDivElement>(null);
    const [open, setOpen] = useState(false);
    useDismiss(box, open, useCallback(() => setOpen(false), []), '[role="dialog"]');
    // A host's board draws the parts into this tree through a portal, whose presses React hands to the board: read them off the DOM.
    useEffect(() => {
        const panel = box.current;
        if (!open || !panel) return;
        const press = (event: MouseEvent) => { if (event.target instanceof Element && event.target.closest('[data-header-part="share"]')) setOpen(false); };
        panel.addEventListener('click', press);
        return () => panel.removeEventListener('click', press);
    }, [open]);
    return (
        <div ref={box} className="aw-header__session" data-open={open || undefined}>
            <button type="button" className="aw-header__btn aw-header__more" data-testid="agent-world-header-more" aria-label={label} title={label}
                aria-expanded={open} onClick={() => setOpen(now => !now)}><Icon name="more-horizontal" size={18} /></button>
            <div className="aw-header__parts">{session}</div>
        </div>
    );
}

export function WorldHeader({ copy, project, place, session, brain }: WorldHeaderProps) {
    return (
        <header className="aw-header" data-testid="agent-world-header">
            <div className="aw-header__project" data-header-part="project">{project}</div>
            {place}
            {session ? <SessionParts session={session} label={copy.headerMore} /> : null}
            {brain ? <button type="button" className="aw-header__btn aw-header__brain" data-header-part="brain" data-testid="agent-world-brain" title={copy.brainTitle}
                aria-pressed={brain.shown} onClick={brain.toggle}><Icon name="sparkles" size={16} /><span>{copy.brain}</span></button> : null}
        </header>
    );
}
