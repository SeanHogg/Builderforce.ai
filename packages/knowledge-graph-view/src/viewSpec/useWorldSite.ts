/**
 * The site context the shell provides round the stage (`WorkspaceSiteContext`): the places, how to pick one, what runs,
 * and the host's ONE action source for a place. A place's Run / Stop / Publish in the world (its action bar, its sign's
 * "Expand and run") is the object panel's own Play / Stop / Publish (`ObjectViewModel.onRun` / `onStop` / `onPublish`):
 * on the open object at once; on another place, the shell opens it in the panel first and runs the action once the host
 * has shown it. The open object's place is the one the shell last opened (else the picked one).
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { placeRunOf, type PlaceAction, type TownsListed, type WorkspaceSiteValue } from '../stage/world/hq/siteContext';
import type { AgentWorldCopy } from './agentWorldCopyTypes';
import type { AgentWorldRow, ObjectViewModel, WorldRoom } from './agentWorldTypes';
import type { WorldBuild } from './build/worldBuild';
import type { WorldEditing } from './worldEditing';
import type { InteriorDoor } from './interior/interiorSource';
import type { WorldSessions } from './sessions/worldSessions';
import { useSessionChange } from './useSessionChange';

export interface WorldSiteInputs {
    places: readonly AgentWorldRow[];
    /** Takes a place that opens in its own way (a town, a building in one); false ⇒ it is opened as any other. */
    go?: (id: string) => boolean;
    /** The shell's open-a-place (drawer, host `onPlace`). */
    openPlace: (id: string) => void;
    /** Picks a place in the world (the Selected tab). */
    pickPlace: (id: string) => void;
    picked: string | undefined;
    /** The host's open object (object mode). */
    objectView: ObjectViewModel | undefined;
    /** Whether the host opens places at all (`onPlace`). */
    canOpen: boolean;
    focusPanel: () => void;
    /** The HQ's room design and its writer (`AgentWorldSurfaceProps.room`). */
    room?: WorldRoom | undefined;
    /** The host's editing port (`AgentWorldSurfaceProps.editing`). */
    editing?: WorldEditing | undefined;
    /** The way inside a place (`useWorldInterior`). */
    interior?: InteriorDoor | undefined;
    /** The person's sessions on the ground (`AgentWorldSurfaceProps.sessions`). */
    sessions?: WorldSessions | undefined;
    /** Where the workspace has things, and Build (`AgentWorldSurfaceProps.build`). */
    build?: WorldBuild | undefined;
    /** The towns as a list shows them (`useTownFlights`). */
    towns?: TownsListed | undefined;
    /** The building whose place is open, by its row's id (`WorkspaceSiteValue.openBuilding`). */
    openBuilding?: string | undefined;
    /** The share of the stage an open panel covers now. Keep it between renders. */
    panelShare?: (() => number) | undefined;
    /** The shell's words in the person's language (`WorkspaceSiteValue.copy`). Keep it between renders. */
    copy?: AgentWorldCopy | undefined;
}

/** The object view's own handler for an action; absent ⇒ the host cannot run it. */
export function objectAction(view: Pick<ObjectViewModel, 'onRun' | 'onStop' | 'onPublish'>, action: PlaceAction): (() => void) | undefined {
    return action === 'run' ? view.onRun : action === 'stop' ? view.onStop : view.onPublish;
}

export function useWorldSite({ places, go, openPlace, pickPlace, picked, objectView, canOpen, focusPanel, room, editing, interior, sessions, build, towns, openBuilding, panelShare, copy }: WorldSiteInputs) {
    const [opened, setOpened] = useState<string>();
    const pending = useRef<{ id: string; action: PlaceAction } | null>(null);
    const hasObject = objectView != null;
    // Closing the object puts its place down, and drops an ask still waiting on it.
    useEffect(() => { if (!hasObject) { setOpened(undefined); pending.current = null; } }, [hasObject]);
    // Before the ask below is answered: what was opened or asked for in one session is not another's.
    useSessionChange(sessions?.entered, () => { setOpened(undefined); pending.current = null; });
    const openId = hasObject ? opened ?? picked : undefined;
    // An action asked of a place that was not open runs once the host shows that place's object.
    useEffect(() => {
        const ask = pending.current;
        if (!ask || !objectView || openId !== ask.id) return;
        // A host's page can publish its Play / Publish after its panel shows: the ask waits for the handler, not only the object.
        // Already doing it (a page that starts itself on open): the ask is answered, and must not fire on a later stop.
        if (ask.action === 'run' && (objectView.running || objectView.starting)) { pending.current = null; return; }
        const act = objectAction(objectView, ask.action);
        if (!act) return;
        pending.current = null;
        act();
    }, [objectView, openId]);
    // Only a world place becomes the open object's place (a place TAB opened meanwhile is not one). The place already open in
    // the panel is brought forward rather than opened again (a second click, its plate, its Open chip).
    const open = useCallback((id: string) => {
        if (go?.(id)) return;
        if (hasObject && openId === id) { focusPanel(); return; }
        // A place tab opened meanwhile replaces the panel's object: the world place it showed is put down, so a click on that
        // place opens it again instead of only bringing a panel forward that now shows something else.
        setOpened(places.some((row) => row.id === id) ? id : undefined);
        openPlace(id);
    }, [places, go, openPlace, hasObject, openId, focusPanel]);
    // A click on a place's object OPENS it, straight into the panel: never a Selected pane that only names it beside an
    // Open button. Only a host that opens no places (`canOpen` false) is left with the pick.
    const pickOnly = useCallback((id: string) => { if (!go?.(id)) pickPlace(id); }, [go, pickPlace]);
    const pick = canOpen ? open : pickOnly;
    const value = useMemo<WorkspaceSiteValue>(() => ({
        places, openPlace: open, pickPlace: pick,
        run: placeRunOf(openId, objectView),
        ...(openId ? { openId } : {}),
        ...(hasObject ? { focusPanel } : {}),
        ...(room ? { room } : {}),
        ...(editing ? { editing } : {}),
        ...(interior ? { interior } : {}),
        ...(sessions ? { sessions } : {}),
        ...(build ? { build } : {}),
        ...(towns ? { towns } : {}),
        ...(openBuilding ? { openBuilding } : {}),
        ...(panelShare ? { panelShare } : {}),
        ...(copy ? { copy } : {}),
        ...(canOpen ? {
            placeAction: (id: string, action: PlaceAction) => {
                pending.current = null;
                if (objectView && openId === id) {
                    // The open object answers at once. One whose Run / Publish is not contributed yet keeps the ask, as above; a Run
                    // of an object already running or starting, or a Stop of one that is not, is already answered.
                    const act = objectAction(objectView, action);
                    const busy = objectView.running || objectView.starting;
                    if (act) act(); else if (action === 'publish' || (action === 'run' && !busy)) pending.current = { id, action };
                    return;
                }
                pending.current = { id, action };
                setOpened(id);
                openPlace(id);
            },
        } : {}),
    }), [places, open, pick, openId, objectView, hasObject, focusPanel, canOpen, openPlace, room, editing, interior, sessions, build, towns, openBuilding, panelShare, copy]);
    return { site: value, openPlace: open };
}
