/**
 * The Agent World's camera on the stage's ONE rig (WP-I): a world placement adopts the world camera model (zoom drives
 * the tilt, the mockup's limits and rates; the interior pitch inside a building) and drops it anywhere else, and the
 * world shell's zoom rail drives the rig: − / + dolly by the mockup's ×1.38 / ×0.72, the track flies to the distance its
 * point stands for, and the knob shows the distance on the same track. Distances are stage units, `U` per world unit.
 */

import { useContext, useEffect } from 'react';
import { WORLD_CAMERA_MOTION, worldCameraModel, worldTrackDistance, worldZoomKnob, type WorldCameraModel } from '@builderforce/agent-world/placement';
import { now, ORBIT_DEG_PER_PX, type RigController } from '@builderforce/stage3d/kit';
import { ZOOM_STEP, type PanZoom } from '@builderforce/stage3d/stage';
import { U } from '../../compute/tasks/placement/levelGeometry';
import { isWorldCamera } from '../../compute/tasks/placement/request';
import { WorldGraphContext, type NavAction, type RigChrome } from '../../viewSpec/worldGraph';
import type { StageBus } from '../anchor/stageBus';
import type { Placement } from '../types';

/** A world placement's camera: the city (or a system, an app) or a building's interior; null for a code level or another camera. */
export function worldCameraOf(placement: Pick<Placement, 'cacheKey' | 'level' | 'worldFloors'>): { interior: boolean } | null {
    if (!isWorldCamera(placement.cacheKey.split('|')[1] ?? '')) return null;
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
export function worldRigChrome(rig: RigController, world: boolean, panZoom: Pick<PanZoom, 'reset'>, settle: () => void): RigChrome {
    const actions: Record<NavAction, () => void> = {
        north: () => rig.orbitBy(rig.yaw / ORBIT_DEG_PER_PX, 0),
        in: () => worldNavZoom(rig, world, 'in'),
        out: () => worldNavZoom(rig, world, 'out'),
        reset: () => panZoom.reset(),
    };
    const chrome: RigChrome = { nav: (action) => { actions[action](); settle(); }, heading: rig.yaw, depth: rig.flat ? 0 : rig.depth };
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

/** Adopts the world camera model and publishes the rail's chrome when the view settles (never per frame). */
export function useWorldRig({ rig, placement, panZoom, settle, bus }: WorldRigOptions): void {
    const world = placement ? worldCameraOf(placement) : null;
    const isWorld = world !== null;
    const interior = world?.interior ?? false;
    // A placement waiting on its generation (null) keeps the model it has.
    const ready = placement !== null;
    const shell = useContext(WorldGraphContext);
    const sinkHeights = shell !== null;
    useEffect(() => {
        if (ready) rig.setCameraModel(isWorld ? stageWorldCameraModel(interior, sinkHeights) : null);
    }, [rig, ready, isWorld, interior, sinkHeights]);
    const publishRig = shell?.publishRig;
    useEffect(() => {
        if (!publishRig) return undefined;
        const send = () => publishRig(worldRigChrome(rig, isWorld, panZoom, settle));
        send();
        const off = bus.onSettle(send);
        return () => { off?.(); publishRig(null); };
    }, [publishRig, rig, isWorld, panZoom, settle, bus]);
}
