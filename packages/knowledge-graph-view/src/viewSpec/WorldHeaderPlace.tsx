/**
 * The header's parts only the World can draw: the logo that shows all of it, where you are (World › the town, or the session, never both ›
 * what is open), a phone's Search, and how many requests need you. It draws them in its own header, and into the page's header where the page
 * has one. How deep the camera is inside a building stays in the HUD (`WorldCrumbs`).
 */
import { Fragment, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Icon } from '@builderforce/design-system/react';
import { fillTemplate } from '../template';
import type { AgentWorldCopy, WorldHeaderHost } from './agentWorldTypes';
import './worldHeader.css';

export interface HeaderCrumb { id: string; name: string; title?: string; /** Absent ⇒ there is nowhere to go from it. */ go?: (() => void) | undefined }

/** The location alone: the last crumb is where you are. On a phone the crumbs are rows of the project menu (`headerFold`). */
export function HeaderCrumbs({ label, crumbs }: { label: string; crumbs: readonly HeaderCrumb[] }) {
    return (
        <nav className="aw-header__crumbs" aria-label={label} data-testid="agent-world-location" data-header-part="location">
            {crumbs.map(({ id, name, title, go }, at) => {
                const here = at === crumbs.length - 1 ? 'location' as const : undefined;
                return <Fragment key={id}>
                    <span className="aw-header__sep" aria-hidden="true"><Icon name="chevron-right" size={14} /></span>
                    {go ? <button type="button" className="aw-header__crumb" data-crumb={id} title={title ?? name} aria-current={here} onClick={go}>{name}</button>
                        : <span className="aw-header__crumb" data-crumb={id} title={title ?? name} aria-current={here}>{name}</span>}
                </Fragment>;
            })}
        </nav>
    );
}

export function HeaderLogo({ copy, mark, onWorld }: { copy: AgentWorldCopy; mark: ReactNode; onWorld: () => void }) {
    return <button type="button" className="aw-header__btn aw-header__logo" data-header-part="logo" data-testid="agent-world-logo" aria-label={copy.worldCrumbTitle} title={copy.worldCrumbTitle} onClick={onWorld}>{mark}</button>;
}

/** A phone's way to the World's own search; on a wider header it is in the World's More. */
export function HeaderSearch({ copy, onSearch }: { copy: AgentWorldCopy; onSearch: () => void }) {
    return <button type="button" className="aw-header__btn aw-header__phone" data-header-part="search" data-testid="agent-world-header-search" aria-label={copy.search} title={copy.search} onClick={onSearch}><Icon name="search" size={18} /></button>;
}

/** What waits for you: the count on the one "needs you" colour, and its words; nothing at none. */
export function HeaderNeeds({ copy, needs, onNeeds }: { copy: AgentWorldCopy; needs: number; onNeeds: () => void }) {
    if (needs <= 0) return null;
    const sentence = fillTemplate(copy.needsYouCount, { n: needs });
    return <button type="button" className="aw-header__btn aw-header__framed aw-needs" data-header-part="needs" data-testid="agent-world-needs" aria-label={sentence} title={sentence} onClick={onNeeds}>
        <b className="aw-needs__count">{needs}</b><span className="aw-header__label">{copy.tabNeedsYou}</span>
    </button>;
}

export interface WorldPlaceOf {
    copy: AgentWorldCopy;
    /** Shows the whole World again. */
    onWorld: () => void;
    /** World › Town › Place of where the camera stands; empty over the whole World. */
    trail: readonly { depth: number; name: string }[];
    climb: (depth: number) => void;
    /** The session the camera is in; undefined away from it, also while it is entered (`useAwayFromSession`). */
    session: { name: string; onDetails?: (() => void) | undefined } | undefined;
    /** What is open in the World's panel. */
    opened: string | undefined;
}

/** Where the camera is (the design's `#crumbs`): the whole World, a town and a place in it, or a session. Never a town and a session together. */
export function worldCrumbs({ copy, onWorld, trail, climb, session, opened }: WorldPlaceOf): HeaderCrumb[] {
    const [, town, place] = trail;
    return [
        { id: 'world', name: copy.worldCrumb, title: copy.worldCrumbTitle, go: onWorld },
        ...(town ? [{ id: 'town', name: town.name, go: () => climb(town.depth) }] : []),
        ...(place ? [{ id: 'place', name: place.name }] : []),
        ...(session && !town ? [{ id: 'session', name: session.name, ...(session.onDetails && { title: copy.sessionDetails, go: session.onDetails }) }] : []),
        ...(opened ? [{ id: 'object', name: opened }] : []),
    ];
}

/** The same parts drawn into the page's own header. A page with one mount (`tools`) gets where you are and what needs you there. */
export function HeaderInPage({ host, place, search, needs }: { host: Exclude<WorldHeaderHost, 'shell'>; place: ReactNode; search: ReactNode; needs: ReactNode }) {
    const count = host.needs === undefined ? host.tools : host.needs;
    return <>
        {host.tools && createPortal(place, host.tools)}
        {host.search && createPortal(search, host.search)}
        {count && createPortal(needs, count)}
    </>;
}
