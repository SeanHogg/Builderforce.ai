/**
 * The World's sessions as a list: what the ground shows, for a person who cannot see or point at it (the Outline, a browser without
 * 3D), and for a host without a list of its own. Every row enters its session, as a click on its area does. Where the host lets
 * sessions be changed, one is started here, its details are opened, and two are chosen to be merged.
 */

import { sessionTone } from '@builderforce/creation-canvas-contract';
import { useContext, useState, type CSSProperties, type ReactNode } from 'react';
import { fillTemplate } from '../../template';
import { WorkspaceSiteContext } from '../../stage/world/hq/siteContext';
import { AGENT_WORLD_COPY_EN } from '../agentWorldCopy';
import type { AgentWorldCopy } from '../agentWorldCopyTypes';
import { isManaged, startSessionMerge, undoStep, type ManagedSessions } from './sessionActions';
import { useDeskState } from './sessionDesk';
import { canMerge } from './sessionMoves';
import { stepText } from './sessionWords';
import { standsOnGround, type WorldSessionEntry, type WorldSessions } from './worldSessions';
import './sessionList.css';

/** What a session's row and its label on the ground both say beside its name. */
export function sessionFacts({ objectCount, needsYou, running }: WorldSessionEntry, copy: AgentWorldCopy): string[] {
    return [
        fillTemplate(copy.sessionObjects, { n: objectCount }),
        ...(needsYou > 0 ? [fillTemplate(copy.needsYouCount, { n: needsYou })] : []),
        ...(running ? [copy.sessionRunning] : []),
    ];
}

/** The name of the way into a session, or that the person is in it. */
export const sessionWayIn = (title: string, here: boolean, copy: AgentWorldCopy): string =>
    fillTemplate(here ? copy.sessionHere : copy.sessionEnter, { name: title });

interface ListProps {
    sessions: WorldSessions;
    copy: AgentWorldCopy;
    /** What stands before and after a row's own button. */
    before?: (row: WorldSessionEntry) => ReactNode;
    after?: (row: WorldSessionEntry) => ReactNode;
}

function Group({ title, rows, sessions, copy, before, after }: ListProps & { title: string; rows: readonly WorldSessionEntry[] }) {
    if (!rows.length) return null;
    return <section className="aw-sessions__group" aria-label={title}>
        <h3>{title}</h3>
        <ul>{rows.map((row) => {
            const here = row.id === sessions.entered, facts = sessionFacts(row, copy).join(' · ');
            const tone = standsOnGround(row) ? { '--session-tone': sessionTone(row.stand.area.hue) } as CSSProperties : undefined;
            return <li key={row.id}>
                {before?.(row)}
                <button type="button" className="aw-sessions__row" style={tone} data-session-row={row.id} aria-current={here ? 'true' : undefined}
                    aria-label={`${sessionWayIn(row.title, here, copy)}. ${facts}`} onClick={() => { if (!here) sessions.enter(row.id); }}>
                    <i aria-hidden="true" /><b>{row.title}</b><small>{facts}</small>
                </button>
                {after?.(row)}
            </li>;
        })}</ul>
    </section>;
}

function Groups(props: ListProps) {
    const { sessions: { list }, copy } = props;
    if (!list.length) return <p className="aw-empty">{copy.emptySessions}</p>;
    return <>
        <Group {...props} title={copy.sessionsOnGround} rows={list.filter(standsOnGround)} />
        <Group {...props} title={copy.sessionsOffGround} rows={list.filter((row) => !standsOnGround(row))} />
    </>;
}

/** The list of a host that lets its sessions be changed. */
function ManagedList({ sessions, copy }: { sessions: ManagedSessions; copy: AgentWorldCopy }) {
    const { desk } = sessions.manage, { steps, busy } = useDeskState(desk), last = steps[steps.length - 1];
    const [chosen, setChosen] = useState<readonly string[]>([]);
    const mergeable = sessions.list.filter(canMerge), two = chosen.filter((id) => mergeable.some((row) => row.id === id));
    /** Two at most: a third one takes the place of the first. */
    const choose = (id: string, on: boolean) => setChosen([...two.filter((one) => one !== id), ...(on ? [id] : [])].slice(-2));
    const merge = () => { if (startSessionMerge(sessions, two[0]!, two[1]!)) setChosen([]); };
    return <div className="aw-sessions" data-testid="agent-world-sessions">
        <div className="aw-sessions__acts">
            <button type="button" className="ds-btn primary" disabled={busy} onClick={() => desk.start({ kind: 'name' })}>{copy.sessionNew}</button>
            {two.length ? <button type="button" className="ds-btn" disabled={busy || two.length < 2} onClick={merge}>{copy.sessionMergeSelected}</button> : null}
        </div>
        {last ? <p className="aw-sessions__step"><span>{stepText(last, copy)}</span>
            <button type="button" className="ds-btn" disabled={busy} onClick={() => void undoStep(sessions, last)}>{copy.sessionUndo}</button></p> : null}
        <Groups sessions={sessions} copy={copy}
            before={mergeable.length < 2 ? undefined : (row) => <label className="aw-sessions__pick">{canMerge(row)
                ? <input type="checkbox" checked={two.includes(row.id)} aria-label={fillTemplate(copy.sessionSelect, { name: row.title })} onChange={(e) => choose(row.id, e.target.checked)} /> : null}</label>}
            after={(row) => <button type="button" className="aw-sessions__more" title={copy.sessionDetails} aria-label={fillTemplate(copy.sessionDetailsOf, { name: row.title })}
                disabled={busy} onClick={() => desk.start({ kind: 'details', id: row.id, section: 'objects' })}>…</button>} />
    </div>;
}

export function SessionList({ sessions, copy }: { sessions: WorldSessions; copy: AgentWorldCopy }) {
    if (isManaged(sessions)) return <ManagedList sessions={sessions} copy={copy} />;
    if (!sessions.list.length) return <Groups sessions={sessions} copy={copy} />;
    return <div className="aw-sessions" data-testid="agent-world-sessions"><Groups sessions={sessions} copy={copy} /></div>;
}

/** The list for what stands in for the ground; nothing where the host offers no sessions. */
export function SessionsHere() {
    const site = useContext(WorkspaceSiteContext), sessions = site?.sessions;
    return sessions && (sessions.list.length || isManaged(sessions)) ? <SessionList sessions={sessions} copy={site.copy ?? AGENT_WORLD_COPY_EN} /> : null;
}
