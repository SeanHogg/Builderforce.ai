/**
 * The objects under a drag, moved where they are drawn: every tagged group of these ids is shifted with the pointer and put back
 * exactly where it was when the drag ends, because the new place comes from the host's own write (or does not come at all).
 */

import { Vector3, type Object3D } from 'three';
import { U } from '../../../compute/tasks/placement/levelGeometry';
import { readHandleTag } from '../../interaction/affordances';

export interface Lift {
    /** Design units from where the objects stood. */
    offset(dx: number, dz: number): void;
    restore(): void;
}

export function liftObjects(scene: Object3D, ids: ReadonlySet<string>): Lift {
    const lifted: { group: Object3D; x: number; z: number; unit: number }[] = [];
    const scale = new Vector3();
    const visit = (o: Object3D): void => {
        const tag = readHandleTag(o.userData);
        if (!tag) { for (const child of o.children) visit(child); return; }
        if (!ids.has(tag.key)) return;
        o.parent?.getWorldScale(scale);
        lifted.push({ group: o, x: o.position.x, z: o.position.z, unit: U / (o.parent ? scale.x || 1 : 1) });
    };
    visit(scene);
    return {
        offset: (dx, dz) => { for (const { group, x, z, unit } of lifted) { group.position.x = x + dx * unit; group.position.z = z + dz * unit; } },
        restore: () => { for (const { group, x, z } of lifted) { group.position.x = x; group.position.z = z; } },
    };
}
