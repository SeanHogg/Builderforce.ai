/**
 * The site context the shell provides round the stage (`WorkspaceSiteContext`): the places, how to pick one, what runs,
 * and the host's ONE action source for a place. A place's Run / Stop / Publish in the world (its action bar, its sign's
 * "Expand and run") is the object panel's own Play / Stop / Publish (`ObjectViewModel.onRun` / `onStop` / `onPublish`):
 * on the open object at once; on another place, the shell opens it in the panel first and runs the action once the host
 * has shown it. The open object's place is the one the shell last opened (else the picked one).
 */

import { useEffect, useMemo, useRef, useState } from 'react';
import { placeRunOf, type PlaceAction, type WorkspaceSiteValue } from '../stage/world/hq/siteContext';
import type { AgentWorldRow, ObjectViewModel } from './agentWorldTypes';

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
}

/** The object view's own handler for an action; absent ⇒ the host cannot run it. */
export function objectAction(view: Pick<ObjectViewModel, 'onRun' | 'onStop' | 'onPublish'>, action: PlaceAction): (() => void) | undefined {
    return action === 'run' ? view.onRun : action === 'stop' ? view.onStop : view.onPublish;
}

export function useWorldSite({ places, openPlace, pickPlace, picked, objectView, hostObject, canOpen, focusPanel }: WorldSiteInputs) {
    const [opened, setOpened] = useState<string>();
    const pending = useRef<{ id: string; action: PlaceAction } | null>(null);
    const hasObject = objectView != null || hostObject;
    // Closing the object puts its place down.
    useEffect(() => { if (!hasObject) setOpened(undefined); }, [hasObject]);
    const openId = hasObject ? opened ?? picked : undefined;
    // An action asked of a place that was not open runs once the host shows that place's object.
    useEffect(() => {
        const ask = pending.current;
        if (!ask || !objectView || openId !== ask.id) return;
        pending.current = null;
        objectAction(objectView, ask.action)?.();
    }, [objectView, openId]);
    // Only a world place becomes the open object's place (a place TAB opened meanwhile is not one).
    const open = (id: string) => { if (places.some((row) => row.id === id)) setOpened(id); openPlace(id); };
    const value = useMemo<WorkspaceSiteValue>(() => ({
        places, openPlace: pickPlace,
        run: placeRunOf(openId, objectView),
        ...(openId ? { openId } : {}),
        ...(hasObject ? { focusPanel } : {}),
        ...(canOpen ? {
            placeAction: (id: string, action: PlaceAction) => {
                if (objectView && openId === id) { objectAction(objectView, action)?.(); return; }
                pending.current = { id, action };
                setOpened(id);
                openPlace(id);
            },
        } : {}),
    }), [places, pickPlace, openId, objectView, hasObject, focusPanel, canOpen, openPlace]);
    return { site: value, openPlace: open };
}
