/** Merging two sessions in the panel: which one to merge with, then which name and colour stay and what becomes of the rest. */

import { useMemo, type CSSProperties } from 'react';
import { leftOutOfMerge, namesOf, type SessionContents } from '@builderforce/creation-canvas-contract';
import { fillTemplate } from '../../template';
import type { AgentWorldCopy } from '../agentWorldCopyTypes';
import { mergeNow, startSessionMerge, type ManagedSessions } from './sessionActions';
import { useDeskState, type SessionTask } from './sessionDesk';
import { canMerge, planSessionMerge, type SessionMergePlan } from './sessionMoves';
import { useSessionContents } from './useSessionContents';
import { WhenRead } from './WhenRead';
import { sessionTone, type StandingSession, type WorldSessionEntry } from './worldSessions';

const toneOf = ({ stand }: StandingSession): CSSProperties => ({ '--session-tone': sessionTone(stand.area.hue) }) as CSSProperties;

/** The other sessions that can be merged with this one. */
export function SessionMergePick({ sessions, entry, copy }: { sessions: ManagedSessions; entry: WorldSessionEntry; copy: AgentWorldCopy }) {
    const others = sessions.list.filter(canMerge).filter(({ id }) => id !== entry.id);
    return <section aria-label={copy.sessionActMerge}>
        <h3>{fillTemplate(copy.sessionMergeWith, { name: entry.title })}</h3>
        {others.length ? <ul className="aw-session__choices">{others.map((other) => <li key={other.id}>
            <button type="button" className="ds-btn" style={toneOf(other)} onClick={() => startSessionMerge(sessions, entry.id, other.id)}><i aria-hidden="true" />{other.title}</button>
        </li>)}</ul> : <p>{copy.sessionMergeNobody}</p>}
        {others.length ? <p>{copy.sessionMergeClick}</p> : null}
    </section>;
}

function whereText({ how }: SessionMergePlan, copy: AgentWorldCopy): string {
    if (how.kind === 'around') return copy.sessionMergeAround;
    return how.kind === 'away' ? copy.sessionMergeAway : fillTemplate(copy.sessionMergeBeside, { name: how.moved.title, other: how.other.title });
}

/** Who will not see the merged session; null when everybody will. */
function leftOutText({ target, source }: SessionMergePlan, read: ReadonlyMap<string, SessionContents>, copy: AgentWorldCopy): string | null {
    const people = leftOutOfMerge(read.get(target.id)?.people ?? [], [read.get(source.id)?.people ?? []]), names = namesOf(people);
    if (people.length === 0) return null;
    return names ? fillTemplate(copy.sessionMergeLeftOut, { n: people.length, names }) : fillTemplate(copy.sessionMergeLeftOutCount, { n: people.length });
}

export function SessionMergeChoice({ sessions, task, copy }: { sessions: ManagedSessions; task: Extract<SessionTask, { kind: 'merge' }>; copy: AgentWorldCopy }) {
    const { manage } = sessions, { desk } = manage, { busy, problem } = useDeskState(desk);
    const contents = useSessionContents(manage, task.ids);
    const plan = useMemo(() => planSessionMerge(sessions, task.ids, task.keep), [sessions, task]);
    if (!plan) return <section aria-label={copy.sessionMergeTitle}>
        <h3>{copy.sessionMergeTitle}</h3>
        <p role="alert">{copy.sessionNoRoom}</p>
        <div className="aw-session__acts"><button type="button" className="ds-btn" onClick={() => desk.stop()}>{copy.sessionCancel}</button></div>
    </section>;
    const both = [plan.target, plan.source].sort((a, b) => task.ids.indexOf(a.id) - task.ids.indexOf(b.id));
    const objects = task.ids.reduce((sum, id) => sum + (contents.read.get(id)?.objects.length ?? 0), 0);
    // What was read is what the person decides by: once it is out of date they read it again before anything is merged.
    const stale = problem?.code === 'session_changed', leftOut = leftOutText(plan, contents.read, copy);
    return <section aria-label={copy.sessionMergeTitle}>
        <h3>{copy.sessionMergeTitle}</h3>
        <fieldset className="aw-session__keep" disabled={busy}>
            <legend>{copy.sessionMergeKeep}</legend>
            {both.map((one) => <label key={one.id} style={toneOf(one)}>
                <input type="radio" name="session-keep" value={one.id} checked={plan.kept.id === one.id} onChange={() => desk.start({ ...task, keep: one.id })} /><i aria-hidden="true" />{one.title}
            </label>)}
        </fieldset>
        <WhenRead contents={contents} copy={copy}>
            <h4>{copy.sessionMergeFacts}</h4>
            <ul>
                <li>{fillTemplate(copy.sessionMergeObjects, { n: objects })}</li>
                <li>{copy.sessionMergeChats}</li>
                <li>{whereText(plan, copy)}</li>
                {leftOut ? <li>{leftOut}</li> : null}
                <li>{copy.sessionMergeStaysBehind}</li>
            </ul>
            <p>{copy.sessionMergeOutline}</p>
        </WhenRead>
        <div className="aw-session__acts">
            {stale ? <button type="button" className="ds-btn primary" onClick={() => { desk.report(null); contents.again(); }}>{copy.sessionRetry}</button>
                : <button type="button" className="ds-btn primary" disabled={busy || contents.state !== 'ready'} onClick={() => void mergeNow(sessions, task.ids, task.keep, contents.read)}>
                    {fillTemplate(copy.sessionMergeInto, { name: plan.kept.title })}
                </button>}
            <button type="button" className="ds-btn" disabled={busy} onClick={() => desk.stop()}>{copy.sessionCancel}</button>
        </div>
    </section>;
}
