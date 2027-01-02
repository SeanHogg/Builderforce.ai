/**
 * THE ONE WORLD'S CONTRACT WITH ITS HOSTS (the web canvas, VS Code, Synapse). Every capability is here and none is optional, so a host
 * that leaves one out does not compile. The only way not to offer one is to say why (`WorldAbsence`), and the World shows that reason
 * where a person looks for the capability. What the World has to tell (`notices`) is as much a part of it. How a host lays the World
 * out (its header, its budget meter, its project menu) is not: those props stay optional.
 */

import type { ReactElement, ReactNode } from 'react';
import { fillTemplate } from '../template';
import type { AgentWorldCopy, AgentWorldRow, AgentWorldSurfaceProps, WorldRoom } from './agentWorldTypes';
import { AGENT_WORLD_COPY_EN } from './agentWorldCopy';
import type { WorldBuild } from './build/worldBuild';
import type { InteriorSource } from './interior/interiorSource';
import type { RecordedReplay } from './recordedReplay';
import type { WorldSessions } from './sessions/worldSessions';
import type { WorldEditing } from './worldEditing';
import type { WorldNotice } from './worldNotices';
import type { WorldTown } from './worldTowns';

/** The HQ room as a host supplies it: with the reader for its uploaded models, and why one cannot be shown. */
export type HostRoom = WorldRoom & Required<Pick<WorldRoom, 'readModel' | 'modelProblem'>>;

/** The page the World stands on draws the header itself, the session's own parts in it. */
export const IN_PAGE_HEADER = 'pageHeader';

export interface WorldCapabilities {
    /** Arranging the objects on the ground, with the host's undo, permissions and save. */
    editing: WorldEditing;
    /** The people in the session, each where they are. */
    people: readonly AgentWorldRow[];
    /** Going inside an object. */
    interior: InteriorSource;
    room: HostRoom;
    /** The Room design tab (`RoomDesignTab`). */
    roomTab: ReactElement;
    /** The recorded days of the timeline. */
    recorded: RecordedReplay;
    /** The agents assigned to the session. */
    sessionAgents: ReactElement;
    /** Whether it is saved, the people and Share: drawn in the World's header, unless the page draws that header itself. */
    controls: ReactElement | typeof IN_PAGE_HEADER;
    /** The person's sessions, each a coloured area on the one ground, which of them is entered, and the way into another. */
    sessions: WorldSessions;
    /** The towns on the ground, and the product's places that stand in each. Keep the list between renders. */
    towns: readonly WorldTown[];
    /** Where the workspace has things on the one ground, and Build while it is on. */
    build: WorldBuild;
}

/** Why a capability is not offered here, and the words for it. */
const ABSENCE_WORDS = {
    connecting: 'absentConnecting', signedOut: 'absentSignedOut', unreachable: 'absentUnreachable', noSession: 'absentNoSession',
    noProject: 'absentNoProject', draft: 'absentDraft', viewOnly: 'absentViewOnly', failed: 'absentFailed', onWeb: 'absentOnWeb',
} as const satisfies Readonly<Record<string, keyof AgentWorldCopy>>;
export type WorldAbsence = keyof typeof ABSENCE_WORDS;
export interface NotOffered { readonly notOffered: WorldAbsence }

export type WorldHostContract = { readonly [Name in keyof WorldCapabilities]: WorldCapabilities[Name] | NotOffered } & {
    /** What the person must be told, each with what can be done about it: an edit not saved, a conflict. Empty when there is nothing. */
    readonly notices: readonly WorldNotice[];
};

/** Where a person looks for a capability, and so where its absence is explained. */
type AbsencePlace = 'roomTab' | 'agentsTab' | 'timeline' | 'more';

/** What each capability is called and where it is looked for. A full record: a new capability does not compile until it is here. */
const CAPABILITIES: Readonly<Record<keyof WorldCapabilities, { words: keyof AgentWorldCopy; at: AbsencePlace }>> = {
    editing: { words: 'offerEditing', at: 'roomTab' }, people: { words: 'offerPeople', at: 'agentsTab' }, interior: { words: 'offerInterior', at: 'more' },
    room: { words: 'offerRoom', at: 'roomTab' }, roomTab: { words: 'offerRoomTab', at: 'roomTab' }, recorded: { words: 'offerRecorded', at: 'timeline' },
    sessionAgents: { words: 'offerSessionAgents', at: 'agentsTab' }, controls: { words: 'offerControls', at: 'more' },
    sessions: { words: 'offerSessions', at: 'more' }, towns: { words: 'offerTowns', at: 'more' }, build: { words: 'offerBuild', at: 'more' },
};
export const WORLD_CAPABILITIES = Object.keys(CAPABILITIES) as readonly (keyof WorldCapabilities)[];

/** Why something is not offered, in the reader's words. */
export const absenceText = (reason: WorldAbsence, copy: Partial<AgentWorldCopy>): string => copy[ABSENCE_WORDS[reason]] ?? AGENT_WORLD_COPY_EN[ABSENCE_WORDS[reason]];
export const notOffered =(reason: WorldAbsence): NotOffered => ({ notOffered: reason });
export const isNotOffered = (value: unknown): value is NotOffered => typeof value === 'object' && value !== null && 'notOffered' in value;

/** What is not offered, by its reason. Editing that only looks is not offered either: whoever may not change the session is told so. */
export function worldAbsences(contract: WorldHostContract): ReadonlyMap<WorldAbsence, readonly (keyof WorldCapabilities)[]> {
    const { editing } = contract;
    const absences = new Map<WorldAbsence, (keyof WorldCapabilities)[]>();
    for (const name of WORLD_CAPABILITIES) {
        const value = contract[name];
        const reason = isNotOffered(value) ? value.notOffered : name === 'editing' && !isNotOffered(editing) && !editing.editable ? 'viewOnly' : null;
        if (reason) absences.set(reason, [...absences.get(reason) ?? [], name]);
    }
    return absences;
}

/** What is looked for `at` one place and not offered, with why: one line for each reason. Undefined when all of it is offered. */
function absentAt(contract: WorldHostContract, at: AbsencePlace, copy: AgentWorldCopy): ReactElement | undefined {
    const lines = [...worldAbsences(contract)].flatMap(([reason, names]) => {
        const here = names.filter(name => CAPABILITIES[name].at === at);
        return here.length ? [{ reason, what: here.map(name => copy[CAPABILITIES[name].words]).join(', ') }] : [];
    });
    return lines.length ? <div className="aw-absent" role="note" data-testid="agent-world-not-offered">
        {lines.map(({ reason, what }) => <p key={reason} data-reason={reason}>{fillTemplate(copy.absentLine, { what, why: absenceText(reason, copy) })}</p>)}
    </div> : undefined;
}

/** Only `worldHostProps` makes one, and `heldHostProps` from one: its key is not exported, so a World cannot be drawn with these props put together by hand. */
const FROM_CONTRACT = Symbol('from the World\'s contract');
type OfferedProps = Pick<AgentWorldSurfaceProps, 'editing' | 'people' | 'interior' | 'room' | 'recorded' | 'placePanels' | 'tabPanels' | 'absent' | 'controls' | 'notices' | 'sessions' | 'towns' | 'build'>;
export type WorldHostProps = OfferedProps & Required<Pick<AgentWorldSurfaceProps, 'notices'>> & { readonly [FROM_CONTRACT]: true };

/** The contract as the World's props: what is offered is passed on, what is not is explained where it is looked for. `tabPanels` are the host's own. */
export function worldHostProps(contract: WorldHostContract, { copy: words, tabPanels }: Pick<AgentWorldSurfaceProps, 'copy' | 'tabPanels'> = {}): WorldHostProps {
    const { editing, people, interior, room, roomTab, recorded, sessionAgents, controls, sessions, towns, build, notices } = contract;
    const copy = { ...AGENT_WORLD_COPY_EN, ...words };
    const noRoom = absentAt(contract, 'roomTab', copy);
    const more = absentAt(contract, 'more', copy), timeline = absentAt(contract, 'timeline', copy);
    // A host that fills the Agents tab itself (the app's workforce, away from any session) keeps it.
    const agents: ReactNode = !isNotOffered(sessionAgents) ? sessionAgents : tabPanels && 'agents' in tabPanels ? tabPanels.agents : absentAt(contract, 'agentsTab', copy);
    return {
        [FROM_CONTRACT]: true,
        notices,
        ...(!isNotOffered(editing) && { editing }),
        ...(!isNotOffered(people) && { people }),
        ...(!isNotOffered(interior) && { interior }),
        ...(!isNotOffered(room) && { room }),
        ...(!isNotOffered(recorded) && { recorded }),
        ...(!isNotOffered(controls) && controls !== IN_PAGE_HEADER && { controls }),
        ...(!isNotOffered(sessions) && { sessions }),
        ...(!isNotOffered(towns) && { towns }),
        ...(!isNotOffered(build) && { build }),
        ...((more || timeline) && { absent: { ...(more && { more }), ...(timeline && { timeline }) } }),
        placePanels: { room: isNotOffered(roomTab) ? noRoom : roomTab },
        tabPanels: { ...tabPanels, agents },
    };
}

/** The same World with nobody's session on show in it: the one ground as it is laid out, and nothing that can be done to it, told or missed. */
export function heldHostProps({ sessions, towns, build }: WorldHostProps): WorldHostProps {
    return {
        [FROM_CONTRACT]: true,
        notices: [],
        ...(sessions && { sessions }),
        ...(towns && { towns }),
        ...(build && { build: { layout: build.layout, canLayout: false, tool: null } }),
    };
}
