/**
 * The World's sessions as a list: what the ground shows, for a person who cannot see or point at it (the Outline, a browser without
 * 3D), and for a host without a list of its own. Every row enters its session, as a click on its area does.
 */

import { useContext, type CSSProperties } from 'react';
import { fillTemplate } from '../../template';
import { WorkspaceSiteContext } from '../../stage/world/hq/siteContext';
import { AGENT_WORLD_COPY_EN } from '../agentWorldCopy';
import type { AgentWorldCopy } from '../agentWorldCopyTypes';
import { WorldGraphContext } from '../worldGraph';
import { sessionTone, standsOnGround, type WorldSessionEntry, type WorldSessions } from './worldSessions';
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

function Group({ title, rows, sessions, copy }: { title: string; rows: readonly WorldSessionEntry[]; sessions: WorldSessions; copy: AgentWorldCopy }) {
    if (!rows.length) return null;
    return <section className="aw-sessions__group" aria-label={title}>
        <h3>{title}</h3>
        <ul>{rows.map((row) => {
            const here = row.id === sessions.entered, facts = sessionFacts(row, copy).join(' · ');
            const tone = standsOnGround(row) ? { '--session-tone': sessionTone(row.stand.area.hue) } as CSSProperties : undefined;
            return <li key={row.id}>
                <button type="button" className="aw-sessions__row" style={tone} data-session-row={row.id} aria-current={here ? 'true' : undefined}
                    aria-label={`${sessionWayIn(row.title, here, copy)}. ${facts}`} onClick={() => { if (!here) sessions.enter(row.id); }}>
                    <i aria-hidden="true" /><b>{row.title}</b><small>{facts}</small>
                </button>
            </li>;
        })}</ul>
    </section>;
}

export function SessionList({ sessions, copy }: { sessions: WorldSessions; copy: AgentWorldCopy }) {
    if (!sessions.list.length) return <p className="aw-empty">{copy.emptySessions}</p>;
    return <div className="aw-sessions" data-testid="agent-world-sessions">
        <Group title={copy.sessionsOnGround} rows={sessions.list.filter(standsOnGround)} sessions={sessions} copy={copy} />
        <Group title={copy.sessionsOffGround} rows={sessions.list.filter((row) => !standsOnGround(row))} sessions={sessions} copy={copy} />
    </div>;
}

/** The list for what stands in for the ground; nothing where the host offers no sessions. */
export function SessionsHere() {
    const sessions = useContext(WorkspaceSiteContext)?.sessions;
    const copy = useContext(WorldGraphContext)?.copy ?? AGENT_WORLD_COPY_EN;
    return sessions?.list.length ? <SessionList sessions={sessions} copy={copy} /> : null;
}
