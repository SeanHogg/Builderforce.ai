/**
 * What the World's one left panel shows while something is done to a session (`sessionDesk.ts`): its details, a new one's name, the
 * merge of two, and taking one away. Where a place is asked for and there is no 3D ground to point at, the place in numbers.
 */

import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { confirmsSessionName, type SessionContents } from '@builderforce/creation-canvas-contract';
import { IconBarDanger } from '@builderforce/design-system/react';
import { autoHue } from '../../stage/world/sessions/sessionGround';
import { fillTemplate } from '../../template';
import type { AgentWorldCopy } from '../agentWorldCopyTypes';
import { SessionActionRow, type SessionActionId } from './SessionActionRow';
import { SessionGroundForm } from './SessionGroundForm';
import { SessionMergeChoice, SessionMergePick } from './SessionMergePanel';
import { deleteSession, editSession, takeOffGround, type ManagedSessions } from './sessionActions';
import { isGroundTask, useDeskState, type SessionTask } from './sessionDesk';
import { problemText } from './sessionWords';
import { useSessionContents } from './useSessionContents';
import { WhenRead } from './WhenRead';
import { sessionTone, standsOnGround, type WorldSessionEntry } from './worldSessions';
import './sessionPanel.css';

/** The longest name a new session takes. */
const NAME_MAX = 40;

export interface SessionPanelProps {
    sessions: ManagedSessions;
    copy: AgentWorldCopy;
    /** What the host has to say about the entered session (its phase and what is next). */
    more?: ReactNode;
}

/** The session a task is about. */
export const taskSession = (sessions: Pick<ManagedSessions, 'list'>, task: SessionTask | null): WorldSessionEntry | undefined =>
    (task && 'id' in task ? sessions.list.find(({ id }) => id === task.id) : undefined);

export function SessionPanel({ sessions, copy, more }: SessionPanelProps) {
    const { task, problem } = useDeskState(sessions.manage.desk);
    return <div className="aw-session" data-testid="session-panel">
        <TaskBody sessions={sessions} task={task} copy={copy} more={more} />
        {problem ? <p className="aw-session__problem" role="alert">{problemText(problem, copy)}</p> : null}
    </div>;
}

function TaskBody({ sessions, task, copy, more }: SessionPanelProps & { task: SessionTask | null }) {
    const entry = taskSession(sessions, task);
    if (!task) return null;
    if (task.kind === 'name') return <NewSession sessions={sessions} copy={copy} />;
    if (task.kind === 'merge') return <SessionMergeChoice sessions={sessions} task={task} copy={copy} />;
    if (isGroundTask(task)) return <>
        {entry && !(task.kind === 'resize' && task.fresh) ? <SessionActionRow sessions={sessions} entry={entry} value={task.kind} copy={copy} /> : null}
        <SessionGroundForm key={task.kind} sessions={sessions} task={task} copy={copy} />
    </>;
    if (!entry || task.kind === 'agents') return null;
    if (task.kind === 'pickMerge') return <>
        <SessionActionRow sessions={sessions} entry={entry} value="pickMerge" copy={copy} />
        <SessionMergePick sessions={sessions} entry={entry} copy={copy} />
    </>;
    const row = (value: SessionActionId | null) => <SessionActionRow sessions={sessions} entry={entry} value={value} copy={copy} />;
    switch (task.section) {
        case 'objects': return <>{row('objects')}<Objects sessions={sessions} entry={entry} copy={copy} />{entry.id === sessions.entered ? more : null}<Danger sessions={sessions} entry={entry} copy={copy} /></>;
        case 'rename': return <>{row('rename')}<Rename key={entry.id} sessions={sessions} entry={entry} copy={copy} /><Danger sessions={sessions} entry={entry} copy={copy} /></>;
        case 'takeOff': return <TakeOff sessions={sessions} entry={entry} copy={copy} />;
        case 'delete': return <Delete key={entry.id} sessions={sessions} entry={entry} copy={copy} />;
    }
}

interface PartProps { sessions: ManagedSessions; entry: WorldSessionEntry; copy: AgentWorldCopy }

function Objects({ sessions, entry, copy }: PartProps) {
    const { manage } = sessions, contents = useSessionContents(manage, [entry.id]), read = contents.read.get(entry.id);
    return <WhenRead contents={contents} copy={copy}>{read ? <>
        <p className="aw-session__facts">{[
            fillTemplate(copy.sessionObjects, { n: read.objects.length }), fillTemplate(copy.sessionLinks, { n: read.links }),
            fillTemplate(copy.sessionAgentCount, { n: read.agents.length }), fillTemplate(copy.sessionMessages, { n: read.messages }),
        ].join(' · ')}</p>
        {read.objects.length ? <ul className="aw-session__objects">{read.objects.map((object) => <li key={object.id}>
            {manage.openObject
                ? <button type="button" className="ds-btn" onClick={() => { manage.desk.stop(); manage.openObject!(entry.id, object.id); }}>{object.title}</button>
                : <span>{object.title}</span>}
        </li>)}</ul> : <p>{copy.sessionEmpty}</p>}
        <p>{copy.sessionShared}</p>
    </> : null}</WhenRead>;
}

/** A session's name and the colour of its boundary. */
function NameForm({ title, hue, save, busy, onSave, onCancel, copy }: {
    title: string; /** Null: it has no boundary to colour. */ hue: number | null; save: string; busy: boolean;
    onSave: (next: { title: string; hue: number }) => void; onCancel: () => void; copy: AgentWorldCopy;
}) {
    const [name, setName] = useState(title), [colour, setColour] = useState(hue ?? 0);
    const field = useRef<HTMLInputElement>(null);
    useEffect(() => { field.current?.focus(); }, []);
    const submit = (e: FormEvent) => {
        e.preventDefault();
        const given = name.trim();
        if (given) onSave({ title: given, hue: colour }); else field.current?.focus();
    };
    return <form className="aw-session__form" onSubmit={submit}>
        <label>{copy.sessionName}<input ref={field} value={name} maxLength={Math.max(NAME_MAX, title.length)} placeholder={copy.sessionNameHint} onChange={(e) => setName(e.target.value)} /></label>
        {hue === null ? null : <label>{copy.sessionColour}<span className="aw-session__hue">
            <i aria-hidden="true" style={{ background: sessionTone(colour) }} /><input type="range" min={0} max={359} value={colour} onChange={(e) => setColour(Number(e.target.value))} />
        </span></label>}
        <div className="aw-session__acts">
            <button type="submit" className="ds-btn primary" disabled={busy}>{save}</button>
            <button type="button" className="ds-btn" disabled={busy} onClick={onCancel}>{copy.sessionCancel}</button>
        </div>
    </form>;
}

function NewSession({ sessions, copy }: { sessions: ManagedSessions; copy: AgentWorldCopy }) {
    const { desk } = sessions.manage;
    // A colour of its own to begin with, unlike that of the one started before it.
    const [hue] = useState(() => autoHue(`new:${sessions.list.length}`));
    return <>
        <p>{copy.sessionNewHint}</p>
        <NameForm title="" hue={hue} save={copy.sessionChoosePlace} busy={false} copy={copy} onSave={(next) => desk.start({ kind: 'place', ...next })} onCancel={() => desk.stop()} />
    </>;
}

function Rename({ sessions, entry, copy }: PartProps) {
    const { desk } = sessions.manage, { busy } = useDeskState(desk);
    return <NameForm title={entry.title} hue={standsOnGround(entry) ? entry.stand.area.hue : null} save={copy.sessionSave} busy={busy} copy={copy}
        onSave={(next) => void editSession(sessions, entry.id, next)} onCancel={() => desk.start({ kind: 'details', id: entry.id, section: 'objects' })} />;
}

function Danger({ sessions, entry, copy }: PartProps) {
    const { desk } = sessions.manage, { id } = entry;
    if (!entry.canEdit) return null;
    const ground = standsOnGround(entry);
    return <IconBarDanger block label={copy.sessionDanger}
        note={<>{ground ? <>{copy.sessionTakeOffHint} </> : null}{entry.running ? copy.sessionDeleteBusy : copy.sessionDeleteHint}</>}
        items={[
            ...(ground ? [{ id: 'takeOff', label: copy.sessionTakeOff, icon: 'layer-guides', run: () => desk.start({ kind: 'details', id, section: 'takeOff' }) }] : []),
            { id: 'delete', label: copy.sessionDelete, icon: 'trash', disabled: entry.running, title: entry.running ? copy.sessionDeleteBusy : undefined, run: () => desk.start({ kind: 'details', id, section: 'delete' }) },
        ]} />;
}

const backTo = ({ sessions: { manage: { desk } }, entry }: PartProps) => () => desk.start({ kind: 'details', id: entry.id, section: 'objects' });

function TakeOff(props: PartProps) {
    const { sessions, entry, copy } = props, { busy } = useDeskState(sessions.manage.desk);
    return <section aria-label={copy.sessionTakeOff}>
        <h3>{fillTemplate(copy.sessionTakeOffAsk, { name: entry.title })}</h3>
        <p>{copy.sessionTakeOffMore}</p>
        <div className="aw-session__acts">
            <button type="button" className="ds-btn primary" disabled={busy} onClick={() => void takeOffGround(sessions, entry.id)}>{copy.sessionTakeOff}</button>
            <button type="button" className="ds-btn" disabled={busy} onClick={backTo(props)}>{copy.sessionCancel}</button>
        </div>
    </section>;
}

/** What deleting it takes away, in so many words. */
const deletedWith = (read: SessionContents, copy: AgentWorldCopy): string[] => [
    read.objects.length ? fillTemplate(copy.sessionDeletesObjects, { n: read.objects.length, names: read.objects.map(({ title }) => title).join(', ') }) : copy.sessionDeletesNone,
    fillTemplate(copy.sessionDeletesChat, { n: read.messages }),
    ...(read.links ? [fillTemplate(copy.sessionLinks, { n: read.links })] : []),
];

function Delete(props: PartProps) {
    const { sessions, entry, copy } = props, { manage } = sessions, { busy } = useDeskState(manage.desk);
    const contents = useSessionContents(manage, [entry.id]), read = contents.read.get(entry.id);
    const [typed, setTyped] = useState('');
    const running = entry.running || read?.running === true, mayNot = running ? copy.sessionDeleteBusy : read && !read.canDelete ? copy.sessionDeleteOwner : null;
    const ready = read !== undefined && mayNot === null && confirmsSessionName(typed, entry.title) && !busy;
    return <section aria-label={copy.sessionDelete}>
        <h3>{fillTemplate(copy.sessionDeleteAsk, { name: entry.title })}</h3>
        <WhenRead contents={contents} copy={copy}>{read ? <>
            <h4>{copy.sessionDeletes}</h4>
            <ul>{deletedWith(read, copy).map((line) => <li key={line}>{line}</li>)}</ul>
            <h4>{copy.sessionStays}</h4>
            <p>{copy.sessionStaysMore}</p>
            {mayNot ? <p role="alert">{mayNot}</p> : null}
            <form className="aw-session__form" onSubmit={(e) => { e.preventDefault(); if (ready) void deleteSession(sessions, entry); }}>
                <label>{fillTemplate(copy.sessionTypeName, { name: entry.title })}<input value={typed} autoComplete="off" disabled={mayNot !== null} onChange={(e) => setTyped(e.target.value)} /></label>
                <div className="aw-session__acts">
                    <button type="submit" className="ds-btn danger" disabled={!ready}>{copy.sessionDelete}</button>
                    <button type="button" className="ds-btn" disabled={busy} onClick={backTo(props)}>{copy.sessionCancel}</button>
                </div>
            </form>
            <p>{copy.sessionDeleteUndo}</p>
        </> : null}</WhenRead>
    </section>;
}
