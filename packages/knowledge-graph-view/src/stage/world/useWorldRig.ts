/**
 * The Agent World's camera on the stage's ONE rig (WP-I): a world placement adopts the world camera model (zoom drives
 * the tilt, the mockup's limits and rates; the interior pitch inside a building) and drops it anywhere else, and the
 * world shell's zoom rail drives the rig: − / + dolly by the mockup's ×1.38 / ×0.72, the track flies to the distance its
 * point stands for, and the knob shows the distance on the same track. Distances are stage units, `U` per world unit.
 */

import { useContext, useEffect } from 'react';
import { WORLD_CAMERA_MOTION, worldCameraModel, worldTrackDistance, worldZoomKnob, type WorldCameraModel } from '@builderforce/agent-world/placement';
import { now, ORBIT_DEG_PER_PX, placementCamera, type RigController } from '@builderforce/stage3d/kit';
import { ZOOM_STEP, type PanZoom } from '@builderforce/stage3d/stage';
import { U } from '../../compute/tasks/placement/levelGeometry';
import { isWorldCamera } from '../../compute/tasks/placement/request';
import { WorldGraphContext, WorldRigContext, type NavAction, type RigChrome } from '../../viewSpec/worldGraph';
import { isRailFlat } from '../../viewSpec/worldRail';
import { WorldHeadingContext } from '../../viewSpec/worldHeading';
import { AskedGhostsContext } from '../../surface/askedGhosts';
import type { StageBus } from '../anchor/stageBus';
import type { Placement } from '../types';
import type { GroundRect } from '../../viewSpec/worldEditing';
import { focusGround, surveyGround, worldCameraOf as groundCameraOf, type WorldView } from './field/worldCamera';
import { WorkspaceSiteContext } from './hq/siteContext';

/** A world placement's camera: the city (or a system, an app) or a building's interior; null for a code level or another camera. */
export function worldCameraOf(placement: Pick<Placement, 'cacheKey' | 'level' | 'worldFloors'>): { interior: boolean } | null {
    if (!isWorldCamera(placementCamera(placement))) return null;
    const level = placement.level?.level;
    if (level === 'class' || level === 'function') return null;
    return { interior: placement.worldFloors !== undefined };
}

/** The rail's − / +: under the world model a flight by the mockup's factors, else the stage's own zoom step. */
export function worldNavZoom(rig: RigController, world: boolean, action: 'in' | 'out'): void {
    if (world) rig.dollyTo(rig.distance * (action === 'in' ? WORLD_CAMERA_MOTION.zoomIn : WORLD_CAMERA_MOTION.zoomOut), now(), rig.motionMs);
    else rig.zoomBy(action === 'in' ? ZOOM_STEP : 1 / ZOOM_STEP);
}

/** What the rail reads and drives; the knob and the track only under the world model (without it the knob reads the depth). */
export function worldRigChrome(rig: RigController, world: boolean, panZoom: Pick<PanZoom, 'reset'>, settle: () => void, interior = false): RigChrome {
    const actions: Record<NavAction, () => void> = {
        north: () => rig.orbitBy(rig.yaw / ORBIT_DEG_PER_PX, 0),
        in: () => worldNavZoom(rig, world, 'in'),
        out: () => worldNavZoom(rig, world, 'out'),
        reset: () => panZoom.reset(),
    };
    const chrome: RigChrome = { nav: (action) => { actions[action](); settle(); }, heading: rig.yaw, depth: rig.flat ? 0 : rig.depth, ...(interior ? { interior } : {}) };
    if (!world) return chrome;
    return {
        ...chrome,
        zoom: worldZoomKnob(rig.distance / U),
        track: (fromTop) => { rig.dollyTo(worldTrackDistance(fromTop) * U, now(), rig.motionMs); settle(); },
    };
}

/**
 * The world camera model the stage adopts, in stage units. The mockup's height sink (heights fall as the view goes flat,
 * `extrudeAt`) is the Agent World's own: only inside the world shell (`sinkHeights`). A plain Map holds the marks' extrude
 * at full at every pitch, and its placement's resting depth shapes the heights.
 */
export function stageWorldCameraModel(interior: boolean, sinkHeights: boolean): WorldCameraModel {
    const model = worldCameraModel(U, interior);
    return sinkHeights ? model : { ...model, extrudeAt: FULL_EXTRUDE };
}

const FULL_EXTRUDE = (): number => 1;

export interface WorldRigOptions { rig: RigController; placement: Placement | null; panZoom: Pick<PanZoom, 'reset'>; settle: () => void; bus: StageBus }

/**
 * What the rail shows that moves while the camera does: the heading in whole degrees and the flat-or-3D side of the
 * tilt. A frame whose key matches the last one published republishes nothing (the mockup's `syncNav`, M:3127-3130).
 */
export function rigFrameKey(rig: Pick<RigController, 'yaw' | 'flat' | 'depth'>): string {
    return `${Math.round(rig.yaw)}|${isRailFlat(rig.flat ? 0 : rig.depth) ? 'flat' : '3d'}`;
}

/** A frame key's flat-or-3D side: a crossing republishes the chrome; a heading change alone only moves the compass. */
export const railSideOf = (key: string): string => key.slice(key.indexOf('|') + 1);

/**
 * Adopts the world camera model and publishes the rail's chrome: when the view settles, and on a frame whose tilt crossed
 * into flat or 3D. A frame whose heading crossed a whole degree writes the shell's heading store (`worldHeading.ts`): the
 * compass turns with a drag, and the shell does not re-render (outside the shell, with no store, it republishes).
 */
export function useWorldRig({ rig, placement, panZoom, settle, bus }: WorldRigOptions): void {
    const world = placement ? worldCameraOf(placement) : null;
    const isWorld = world !== null;
    const interior = world?.interior ?? false;
    // A placement waiting on its generation (null) keeps the model it has.
    const ready = placement !== null;
    const shell = useContext(WorldGraphContext);
    // A stage outside the knowledge view (the empty lot) publishes through the shell's rig context instead.
    const lotPublish = useContext(WorldRigContext);
    const sinkHeights = shell !== null;
    // The empty lot is in the shell but in no knowledge view: the site tells both what an open panel covers.
    const panelShare = useContext(WorkspaceSiteContext)?.panelShare;
    useEffect(() => {
        if (ready) rig.setCameraModel(isWorld ? stageWorldCameraModel(interior, sinkHeights) : null);
    }, [rig, ready, isWorld, interior, sinkHeights]);
    const publishRig = shell?.publishRig ?? lotPublish;
    // The shell's compass store: a turn writes the heading there (only the compass re-renders); without one, it republishes.
    const heading = useContext(WorldHeadingContext);
    useEffect(() => {
        if (!publishRig) return undefined;
        let last = '';
        // The ground is the city's: inside a building the host comes out first (`useWorldVisit`).
        const ground = isWorld && !interior ? groundCameraOf(bus) : null;
        const flights = ground && {
            focus: (rect: GroundRect) => focusGround(bus, rect, panelShare?.()),
            survey: (rect: GroundRect) => { surveyGround(bus, rect, panelShare?.()); },
        };
        const send = (rest?: WorldView) => {
            last = rigFrameKey(rig);
            heading?.set(rig.yaw);
            publishRig({ ...worldRigChrome(rig, isWorld, panZoom, settle, interior), ...flights, ...(rest && rest.width > 0 && { rest }) });
        };
        send();
        const off = bus.onSettle(() => send(rig.tweening ? undefined : ground?.view()));
        // Optional: a test's bus may stand in without frames.
        const offFrame = bus.onFrame?.(() => {
            const key = rigFrameKey(rig);
            if (key === last) return;
            if (heading && railSideOf(key) === railSideOf(last)) { last = key; heading.set(rig.yaw); }
            else send();
        });
        // The stage leaving takes its heading with it: the compass faces north again, never the last stage's turn.
        return () => { off?.(); offFrame?.(); heading?.set(0); publishRig(null); };
    }, [publishRig, heading, rig, isWorld, interior, panZoom, settle, bus, panelShare]);
    useAskedZoom(rig, isWorld, panZoom, settle);
}

/** The ask each rig last flew for, kept per rig (stage-scoped), so a remount of the hook does not fly again. */
const flownAsk = new WeakMap<object, number>();

/**
 * Whether an asked question's flight is due on this rig now: once per ask. An ask made before the world camera is up waits
 * for it (no flight is recorded until one happens); clearing the ask (`undefined`) forgets the flight, so asking again flies
 * again. Returns the distance to fly to, or null.
 */
export function askedZoomDue(rig: object, zoomTo: number | undefined, isWorld: boolean): number | null {
    if (zoomTo === undefined) { flownAsk.delete(rig); return null; }
    if (!isWorld || flownAsk.get(rig) === zoomTo) return null;
    flownAsk.set(rig, zoomTo);
    return zoomTo;
}

/**
 * A question that flies the camera (its row's `zoomTo`, "What am I missing?" → 66, M:3222) does it once, when it is asked,
 * through the rail's own zoom track (`RigChrome.track`): the same flight a press on the track makes, no camera path of its own.
 */
function useAskedZoom(rig: RigController, isWorld: boolean, panZoom: Pick<PanZoom, 'reset'>, settle: () => void): void {
    const zoomTo = useContext(AskedGhostsContext).zoomTo;
    useEffect(() => {
        const due = askedZoomDue(rig, zoomTo, isWorld);
        if (due !== null) worldRigChrome(rig, true, panZoom, settle).track?.(worldZoomKnob(due));
    }, [rig, zoomTo, isWorld, panZoom, settle]);
}
