/**
 * The World's camera as the host's editing port asks for it (`WorldCamera`): frame a rectangle, zoom, read a ground point, all in
 * design units. It drives the stage's ONE rig (`rigOf`), so a flight eases, stops and honours reduced motion as every other does.
 */

import { now, rigOf } from '@builderforce/stage3d/kit';
import { U } from '../../../compute/tasks/placement/levelGeometry';
import type { WorldCamera } from '../../../viewSpec/worldEditing';
import type { StageBus } from '../../anchor/stageBus';
import { stagePickOf } from '../../interaction/stagePick';

/** A framed rectangle fills this share of the stage. */
const FILL = 0.8;
/** Nothing is framed closer than this ground width and depth, design units. */
const NEAREST = 6;

export function worldCameraOf(bus: StageBus): WorldCamera {
    const fly = (x: number, z: number, pxPerUnit: number, y = 0) => {
        const rig = rigOf(bus);
        if (!rig || !(pxPerUnit > 0)) return;
        rig.flyTo(x * U, z * U, pxPerUnit / U, now(), rig.motionMs, y * U);
        bus.invalidate();
    };
    return {
        groundAt: (clientX, clientY) => {
            const at = stagePickOf(bus)?.groundAt(clientX, clientY);
            return at ? { x: at[0] / U, z: at[1] / U } : null;
        },
        focus: ({ x, z, width, depth, y }) => {
            const rig = rigOf(bus);
            if (rig) fly(x, z, Math.min(rig.width / Math.max(NEAREST, width), rig.height / Math.max(NEAREST, depth)) * FILL, y);
        },
        view: () => {
            const rig = rigOf(bus);
            if (!rig) return { x: 0, z: 0, width: 0 };
            const [x, z] = rig.orbiting ? [rig.currentOrbit.tx, rig.currentOrbit.tz] : [rig.current.cx, rig.current.cz];
            return { x: x / U, z: z / U, width: rig.width / Math.max(1e-6, rig.pxPerWorld) / U };
        },
        look: ({ x, z, width }) => { const rig = rigOf(bus); if (rig && width > 0) fly(x, z, rig.width / width); },
        zoom: (factor) => { rigOf(bus)?.zoomBy(factor); bus.invalidate(); },
        fromAbove: () => { const rig = rigOf(bus); rig?.topView(now(), rig.motionMs); bus.invalidate(); },
    };
}
