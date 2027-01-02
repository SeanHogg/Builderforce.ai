/**
 * Session details in the World's left panel, opened from the session's name in the header: what the host says of the session (its
 * phase and what is next) and, where the host lets sessions be changed, all that is done to one (`sessions/SessionPanel.tsx`). What a
 * person opens next takes the panel over, so it closes for it.
 */
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import type { AgentWorldCopy } from './agentWorldCopyTypes';
import type { ObjectViewModel } from './objectViewModel';
import { isManaged, undoStep, type ManagedSessions } from './sessions/sessionActions';
import { isGroundTask, useDeskState, type DeskState, type SessionTask } from './sessions/sessionDesk';
import { SessionPanel, taskSession } from './sessions/SessionPanel';
import { problemText, stepText } from './sessions/sessionWords';
import type { WorldSessions } from './sessions/worldSessions';
import type { WorldNotice } from './worldNotices';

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

export interface SessionDetailsInputs {
    session: WorldSession | undefined;
    sessions: WorldSessions | undefined;
    copy: AgentWorldCopy;
    /** What the host has open in the same panel. */
    openedTitle: string | undefined;
}

export interface SessionDetails {
    view: ObjectViewModel | undefined;
    /** What the panel shows of it: another one is a new thing to look at. */
    shows: string | undefined;
    close(): void;
    /** Absent: there is nothing to show of this session. */
    toggle: (() => void) | undefined;
    /** What the World has to tell of a session that was changed, before what the host tells. */
    notices(host: readonly WorldNotice[]): readonly WorldNotice[];
}

/** Is this task the panel's? One that is pointed at on a 3D ground has its words there, and asked-for agents have a tab. */
const inPanel = (task: SessionTask | null, ground: boolean): task is SessionTask =>
    task !== null && task.kind !== 'agents' && !(ground && isGroundTask(task));

function titleOf(sessions: ManagedSessions, task: SessionTask, copy: AgentWorldCopy): string {
    if (task.kind === 'name' || task.kind === 'place') return copy.sessionStart;
    if (task.kind === 'merge') return copy.sessionMergeTitle;
    return taskSession(sessions, task)?.title ?? copy.sessionDetails;
}

const shownAs = (task: SessionTask): string => ('id' in task ? `session:${task.id}` : `session:${task.kind}`);

/** The last thing done, with its way back; and a problem that neither the panel nor the ground shows. */
function noticesOf(sessions: ManagedSessions, { task, steps, told, problem }: DeskState, copy: AgentWorldCopy): WorldNotice[] {
    const { desk } = sessions.manage, last = told ? steps[steps.length - 1] : undefined;
    return [
        ...(problem && (!task || task.kind === 'agents')
            ? [{ id: 'session-problem', tone: 'problem' as const, text: problemText(problem, copy), actions: [{ id: 'dismiss', label: copy.sessionKeep, run: () => desk.report(null) }] }] : []),
        ...(last ? [{ id: 'session-step', tone: 'info' as const, text: stepText(last, copy), actions: [
            { id: 'undo', label: copy.sessionUndo, run: () => void undoStep(sessions, last) },
            { id: 'dismiss', label: copy.sessionKeep, run: () => desk.hush() },
        ] }] : []),
    ];
}

export function useSessionDetails({ session, sessions, copy, openedTitle }: SessionDetailsInputs): SessionDetails {
    const managed = isManaged(sessions) ? sessions : undefined, desk = managed?.manage.desk, state = useDeskState(desk), { task, ground } = state;
    /** Of a session whose host changes nothing: whether what it says is shown. */
    const [open, setOpen] = useState(false);
    useEffect(() => desk?.join(), [desk]);
    const close = useCallback(() => {
        setOpen(false);
        // Asked-for agents are on their way: the session they are in is entered first.
        if (desk && desk.state.task?.kind !== 'agents') desk.stop();
    }, [desk]);
    useEffect(() => { if (openedTitle) close(); }, [openedTitle, close]);

    const details = session?.details, entered = managed?.list.some(({ id }) => id === managed.entered) ? managed.entered : null;
    const notices = (host: readonly WorldNotice[]): readonly WorldNotice[] => {
        const own = managed ? noticesOf(managed, state, copy) : [];
        return own.length ? [...own, ...host] : host;
    };
    const panel = (title: string, body: ReactNode): ObjectViewModel => ({ title, chromeless: true, running: false, onClose: close, body });
    if (managed && inPanel(task, ground)) return {
        view: panel(titleOf(managed, task, copy), <SessionPanel sessions={managed} copy={copy} more={details} />), shows: shownAs(task), close, notices,
        toggle: task.kind === 'details' && task.id === entered ? close : entered === null ? undefined : () => desk!.start({ kind: 'details', id: entered, section: 'objects' }),
    };
    if (managed && entered !== null) return { view: undefined, shows: undefined, close, notices, toggle: () => desk!.start({ kind: 'details', id: entered, section: 'objects' }) };
    const shown = open && details != null;
    return {
        view: shown ? panel(copy.sessionDetails, details) : undefined, shows: shown ? 'details' : undefined, close, notices,
        toggle: details != null ? () => setOpen((now) => !now) : undefined,
    };
}

/**
 * What was asked of a session and is answered elsewhere in the shell. `agents`: the tab of a session's agents, once the person is in
 * it. `ground`: everything that is between the person and the ground goes, since a place is pointed at there. Call it after
 * `useSessionChange`, which puts away what the session before had open. `building`: Build is on, which is done on the open ground too.
 */
export function useSessionAsks(sessions: WorldSessions | undefined, show: { agents(): void; ground(): void }, building = false): void {
    const managed = isManaged(sessions) ? sessions : undefined, { task, ground } = useDeskState(managed?.manage.desk);
    const now = useRef({ managed, show });
    now.current = { managed, show };
    const asked = task?.kind === 'agents' ? task.id : null, entered = managed?.entered, pointed = ground && isGroundTask(task);
    useEffect(() => {
        const { managed: all, show: to } = now.current;
        if (!all || asked === null) return;
        if (entered !== asked) { all.enter(asked); return; }
        all.manage.desk.stop();
        to.agents();
    }, [asked, entered]);
    useEffect(() => { if (pointed) now.current.show.ground(); }, [pointed]);
    useEffect(() => { if (building) now.current.show.ground(); }, [building]);
}
