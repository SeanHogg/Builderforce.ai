/**
 * The world's door steps (WP-I `worldDoorStep`, the mockup's semantic zoom on the camera distance): under the world camera
 * model, zooming close to a building enters it and zooming back out past the leave distance leaves it. Read from the rig's
 * distance and ground target in stage units (`U` per world unit). The band crossings keep the districts and the floors.
 */

import { worldDoorStep, type WorldDoorStep } from '@builderforce/agent-world/placement';
import { placementCamera } from '@builderforce/stage3d/kit';
import { U } from '../../compute/tasks/placement/levelGeometry';
import { isWorldCamera } from '../../compute/tasks/placement/request';
import type { Placement } from '../types';

/** Where the door step applies: the building you are inside (its id), null outside one; undefined where it does not apply. */
export interface WorldDoorScope { inside: string | null; /** Standing on the building itself (not one of its floors). */ atBuilding: boolean }

/**
 * Outside: the city, a system or an app under the world camera. Inside: a building (its elevator placement), on the building
 * or one of its floors. Nowhere else (a class or a function, another camera), and never without the world camera model.
 */
export function worldDoorScope(p: Pick<Placement, 'cacheKey' | 'worldFloors'>, rig: { readonly cameraModel: object | null; readonly orbiting: boolean } | null, top: string | undefined): WorldDoorScope | undefined {
    if (!rig?.cameraModel || !rig.orbiting || !isWorldCamera(placementCamera(p))) return undefined;
    if (p.worldFloors) return top === 'package' || top === 'layer' ? { inside: p.worldFloors.buildingId, atBuilding: top === 'package' } : undefined;
    return top === undefined || top === 'system' || top === 'app' ? { inside: null, atBuilding: false } : undefined;
}

/** This frame's step: the rig's distance and ground target against the marks of the buildings that can be entered. */
export function worldDoorStepOf(p: Pick<Placement, 'position'>, rig: { readonly distance: number; readonly currentOrbit: { readonly tx: number; readonly tz: number } }, inside: string | null,
    buildings: readonly { id: string; key: string }[], slotOf: (key: string) => number): WorldDoorStep {
    const doorways = inside !== null ? [] : buildings.flatMap((b) => {
        const slot = slotOf(b.key);
        return slot < 0 ? [] : [{ id: b.id, x: p.position[slot * 3]!, z: p.position[slot * 3 + 2]! }];
    });
    const o = rig.currentOrbit;
    return worldDoorStep(inside, rig.distance, [o.tx, o.tz], doorways, U);
}

/** How far up the drill a leave climbs: to just above the building's own frame (the city, or the system it stands in). */
export function leaveDepthOf(stack: readonly { level: string }[]): number {
    const at = stack.findIndex((f) => f.level === 'package');
    return at < 0 ? 0 : at;
}
