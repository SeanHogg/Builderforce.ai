/**
 * THE ONE header over the World, the same component on every host (design `agent-world-systems.html`, `<header>`): one row with the
 * logo, the project menu, where you are, the saved dot, the people, what needs you, Share and Brain, in that order. On a phone: the
 * logo, the project, Search, New, what needs you and Brain; the rest stands in the project menu (`headerFold`). Everything that acts
 * on the World stands in the World. Presentation only; a host passes its own project menu and parts.
 */
import { useRef, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Icon } from '@builderforce/design-system/react';
import { HeaderFoldContext, useHeaderFold } from './headerFold';
import './worldHeader.css';

export interface WorldHeaderProps {
    /** The product's mark (`HeaderLogo`). Absent ⇒ the page draws it beside this header. */
    logo?: ReactNode;
    /** The project menu. It draws `HeaderFold`, where the folded parts stand. */
    project: ReactNode;
    /** The location (`HeaderCrumbs`), or the element the World portals it into. */
    place?: ReactNode;
    /** A phone's Search (`HeaderSearch`), or the element the World portals it into. */
    search?: ReactNode;
    /** Build, where no bar over the ground has it; marked `data-header-part`. */
    build?: ReactNode;
    /** A phone's New, in the host's words. */
    create?: { label: string; run(): void } | undefined;
    /** The session's own parts (saved, people), each marked `data-header-part`. Absent ⇒ there is no session to say it about. */
    session?: ReactNode;
    /** What needs you (`HeaderNeeds`), or the element the World portals it into. */
    needs?: ReactNode;
    /** The session's Share. Where there is no room for it, the project menu's own Share row is the way. */
    share?: ReactNode;
    /** The chat's button (`HeaderBrain`). */
    brain?: ReactNode;
}

export function WorldHeader({ logo, project, place, search, build, create, session, needs, share, brain }: WorldHeaderProps) {
    const row = useRef<HTMLElement>(null);
    const fold = useHeaderFold(row);
    return (
        <header ref={row} className="aw-header" data-testid="agent-world-header">
            {logo}
            <HeaderFoldContext.Provider value={fold}><div className="aw-header__project" data-header-part="project">{project}</div></HeaderFoldContext.Provider>
            {fold ? createPortal(<>{place}{build}{session}</>, fold) : place}
            {search}
            {fold ? null : build}
            {create ? <button type="button" className="aw-header__btn aw-header__phone" data-header-part="new" data-testid="agent-world-header-new" aria-label={create.label} title={create.label}
                onClick={create.run}><Icon name="plus" size={18} /></button> : null}
            {fold ? null : session}
            {needs}
            {share ? <div className="aw-header__share">{share}</div> : null}
            {brain}
        </header>
    );
}
