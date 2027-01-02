/**
 * The ground's own tools as tabs of the World's left panel: Systems and the World map, which the host's bar opens by name
 * (`GROUND_TABS`). Only over a session's ground or the whole World; elsewhere there is no bar to open them from.
 */
import { useRef, useState, type ReactNode } from 'react';
import type { AgentWorldCopy } from '../agentWorldCopyTypes';
import type { AgentWorldRow, AgentWorldTab } from '../agentWorldTypes';
import type { WorldSessions } from '../sessions/worldSessions';
import { useSessionChange } from '../useSessionChange';
import type { WorldEditing } from '../worldEditing';
import type { RigChrome } from '../worldGraph';
import { narrowViewport } from '../WorldViewsMenu';
import { SystemsPanel } from './SystemsPanel';
import { useFlight } from './useFlight';
import { NO_SYSTEMS_DRAFT } from './useSystemsDraft';
import { WorldMapPanel } from './WorldMapPanel';

/** The tabs that are in the strip only while they are the one on show: the bar over the ground is the way to them. */
export const GROUND_TABS = ['systems', 'map'] as const satisfies readonly AgentWorldTab[];
export type GroundTab = (typeof GROUND_TABS)[number];
export const isGroundTab = (tab: AgentWorldTab): tab is GroundTab => (GROUND_TABS as readonly AgentWorldTab[]).includes(tab);

export interface GroundToolsInputs {
    tab: AgentWorldTab;
    copy: AgentWorldCopy;
    places: readonly AgentWorldRow[];
    sessions: WorldSessions | undefined;
    editing: WorldEditing | undefined;
    rig: RigChrome | null;
    /** The person is inside something, or at another view of the World. */
    away: boolean;
    comeOut(): void;
    closePanel(): void;
}

export function useGroundTools({ tab, copy, places, sessions, editing, rig, away, comeOut, closePanel }: GroundToolsInputs): Partial<Record<GroundTab, ReactNode>> {
    // On a narrow screen the panel lies over the whole ground, so it gives way to what was flown to.
    const fly = useFlight({ rig, away, comeOut, onFlight: () => { if (narrowViewport()) closePanel(); } });
    // Only the tab on show is mounted; what was typed in Systems is still there when it is shown again.
    const typed = useRef(NO_SYSTEMS_DRAFT);
    // It is of one session's Systems: in another session the panel begins anew, also where it stays on show.
    const [visit, setVisit] = useState(0);
    useSessionChange(sessions?.entered, () => { typed.current = NO_SYSTEMS_DRAFT; setVisit((was) => was + 1); });
    if (!isGroundTab(tab) || !editing && !sessions) return {};
    if (tab === 'map') return { map: <WorldMapPanel copy={copy} places={places} sessions={sessions} rest={rig?.rest} fly={fly} /> };
    // Systems are of one session's objects, so over the whole World the tab says what it needs.
    return { systems: editing ? <SystemsPanel key={visit} copy={copy} places={places} editing={editing} fly={fly} kept={typed} /> : <p className="aw-empty">{copy.absentNoSession}</p> };
}
