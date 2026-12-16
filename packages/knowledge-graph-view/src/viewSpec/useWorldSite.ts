/**
 * The site context the shell provides round the stage (`WorkspaceSiteContext`): the places, how to pick one, what runs,
 * and the host's ONE action source for a place. A place's Run / Stop / Publish in the world (its action bar, its sign's
 * "Expand and run") is the object panel's own Play / Stop / Publish (`ObjectViewModel.onRun` / `onStop` / `onPublish`):
 * on the open object at once; on another place, the shell opens it in the panel first and runs the action once the host
 * has shown it. The open object's place is the one the shell last opened (else the picked one).
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { placeRunOf, type PlaceAction, type WorkspaceSiteValue } from '../stage/world/hq/siteContext';
import type { AgentWorldRow, ObjectViewModel, WorldRoom } from './agentWorldTypes';

export interface WorldSiteInputs {
    places: readonly AgentWorldRow[];
    /** The shell's open-a-place (drawer, host `onPlace`). */
    openPlace: (id: string) => void;
    /** Picks a place in the world (the Selected tab). */
    pickPlace: (id: string) => void;
    picked: string | undefined;
    /** The host's open object (object mode), and whether a host-rendered object panel is open instead. */
    objectView: ObjectViewModel | undefined;
    hostObject: boolean;
    /** Whether the host opens places at all (`onPlace`). */
    canOpen: boolean;
    focusPanel: () => void;
    /** The HQ's room design and its writer (`AgentWorldSurfaceProps.room`). */
    room?: WorldRoom;
}

/** The object view's own handler for an action; absent ⇒ the host cannot run it. */
export function objectAction(view: Pick<ObjectViewModel, 'onRun' | 'onStop' | 'onPublish'>, action: PlaceAction): (() => void) | undefined {
    return action === 'run' ? view.onRun : action === 'stop' ? view.onStop : view.onPublish;
}

export function useWorldSite({ places, openPlace, pickPlace, picked, objectView, hostObject, canOpen, focusPanel, room }: WorldSiteInputs) {
    const [opened, setOpened] = useState<string>();
    const pending = useRef<{ id: string; action: PlaceAction } | null>(null);
    const hasObject = objectView != null || hostObject;
    // Closing the object puts its place down, and drops an ask still waiting on it.
    useEffect(() => { if (!hasObject) { setOpened(undefined); pending.current = null; } }, [hasObject]);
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
    // Only a world place becomes the open object's place (a place TAB opened meanwhile is not one).
    const open = useCallback((id: string) => { if (places.some((row) => row.id === id)) setOpened(id); openPlace(id); }, [places, openPlace]);
    const value = useMemo<WorkspaceSiteValue>(() => ({
        places, openPlace: open, pickPlace,
        run: placeRunOf(openId, objectView),
        ...(openId ? { openId } : {}),
        ...(hasObject ? { focusPanel } : {}),
        ...(room ? { room } : {}),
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
    }), [places, open, pickPlace, openId, objectView, hasObject, focusPanel, canOpen, openPlace, room]);
    return { site: value, openPlace: open };
}
