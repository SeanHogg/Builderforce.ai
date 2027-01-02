/** The one row of what can be done to a session: in its details, and at the top of the stage while it is moved or resized. */

import { IconBar, type IconBarItem } from '@builderforce/design-system/react';
import { fillTemplate } from '../../template';
import type { AgentWorldCopy } from '../agentWorldCopyTypes';
import { archiveSession, type ManagedSessions } from './sessionActions';
import type { SessionTask } from './sessionDesk';
import { canMerge } from './sessionMoves';
import { standsOnGround, type WorldSessionEntry } from './worldSessions';

/** Which of them is open now: a section of the details, or a task. */
export type SessionActionId = 'objects' | 'agents' | 'chat' | 'enter' | 'rename' | 'resize' | 'move' | 'pickMerge';

/** The actions for this session and person, in the design's order; Archive, which the library has too, comes after them. */
export function sessionActionItems(sessions: ManagedSessions, entry: WorldSessionEntry, copy: AgentWorldCopy): IconBarItem[] {
    const { manage } = sessions, { desk } = manage, { id } = entry;
    const begin = (task: SessionTask) => () => desk.start(task);
    const leave = (go: () => void) => () => { desk.stop(); go(); };
    const fixed = !entry.canEdit, here = sessions.entered === id;
    return [
        { id: 'objects', label: copy.sessionActObjects, icon: 'add-object', run: begin({ kind: 'details', id, section: 'objects' }) },
        { id: 'agents', label: copy.sessionActAgents, icon: 'people', run: begin({ kind: 'agents', id }) },
        { id: 'chat', label: copy.sessionActChat, icon: 'message', run: leave(() => manage.openChat(id)) },
        { id: 'enter', label: copy.sessionActGo, icon: 'fit-view', disabled: here, run: leave(() => sessions.enter(id)),
            ...(here && { title: fillTemplate(copy.sessionHere, { name: entry.title }) }) },
        { id: 'rename', label: copy.sessionActRename, icon: 'edit', disabled: fixed, run: begin({ kind: 'details', id, section: 'rename' }) },
        { id: 'resize', label: copy.sessionActResize, icon: 'maximize', disabled: fixed || !standsOnGround(entry), run: begin({ kind: 'resize', id }) },
        { id: 'move', label: copy.sessionActMove, icon: 'move', disabled: fixed, run: begin({ kind: 'move', id }) },
        ...(canMerge(entry) && sessions.list.some((other) => other.id !== id && canMerge(other))
            ? [{ id: 'pickMerge', label: copy.sessionActMerge, icon: 'branch', run: begin({ kind: 'pickMerge', id }) }] : []),
        // A session of this device alone has no library to be archived in.
        ...(entry.canEdit && !entry.onDevice
            ? [{ id: 'archive', label: copy.sessionActArchive, icon: 'archive', run: () => void archiveSession(sessions, entry) }] : []),
    ];
}

export function SessionActionRow({ sessions, entry, value, copy }: { sessions: ManagedSessions; entry: WorldSessionEntry; value: SessionActionId | SessionTask['kind'] | null; copy: AgentWorldCopy }) {
    return <IconBar mode="actions" label={copy.sessionActions} value={value} items={sessionActionItems(sessions, entry, copy)} data={{ 'data-testid': 'session-actions' }} />;
}
