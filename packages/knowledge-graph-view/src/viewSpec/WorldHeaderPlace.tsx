/**
 * Where you are, in the header: World › the session › what is open, then how many requests need you (hidden at none). The World
 * knows all of it, so it draws this in its own header, and into the page's header where the page has one. How deep the camera is
 * inside a building stays in the HUD (`WorldCrumbs`).
 */
import { Fragment } from 'react';
import { fillTemplate } from '../template';
import type { AgentWorldCopy } from './agentWorldTypes';
import './worldHeader.css';

export interface HeaderCrumb { id: string; name: string; title?: string; /** Absent ⇒ there is nowhere to go from it. */ go?: (() => void) | undefined }

/** The location alone: the last crumb is where you are. Only the last one is kept on a phone (`worldHeader.css`). */
export function HeaderCrumbs({ label, crumbs }: { label: string; crumbs: readonly HeaderCrumb[] }) {
    return (
        <nav className="aw-header__crumbs" aria-label={label} data-testid="agent-world-location" data-header-part="location">
            {crumbs.map(({ id, name, title, go }, at) => {
                const here = at === crumbs.length - 1 ? 'location' as const : undefined;
                return <Fragment key={id}>
                    <span className="aw-header__sep" aria-hidden="true">›</span>
                    {go ? <button type="button" className="aw-header__crumb" data-crumb={id} title={title ?? name} aria-current={here} onClick={go}>{name}</button>
                        : <span className="aw-header__crumb" data-crumb={id} title={title ?? name} aria-current={here}>{name}</span>}
                </Fragment>;
            })}
        </nav>
    );
}

export interface WorldHeaderPlaceProps {
    copy: AgentWorldCopy;
    /** Shows the whole World again. */
    onWorld: () => void;
    session: { name: string; onDetails?: (() => void) | undefined } | undefined;
    /** What is open in the World's panel. */
    opened: string | undefined;
    needs: number;
    onNeeds: () => void;
}

export function WorldHeaderPlace({ copy, onWorld, session, opened, needs, onNeeds }: WorldHeaderPlaceProps) {
    const crumbs: HeaderCrumb[] = [
        { id: 'world', name: copy.worldCrumb, title: copy.worldCrumbTitle, go: onWorld },
        ...(session ? [{ id: 'session', name: session.name, ...(session.onDetails && { title: copy.sessionDetails, go: session.onDetails }) }] : []),
        ...(opened ? [{ id: 'object', name: opened }] : []),
    ];
    return <>
        <HeaderCrumbs label={copy.location} crumbs={crumbs} />
        {needs > 0 ? <button type="button" className="ds-chip aw-needs" data-testid="agent-world-needs" data-header-part="needs" onClick={onNeeds}>{fillTemplate(copy.needsYouCount, { n: needs })}</button> : null}
    </>;
}
