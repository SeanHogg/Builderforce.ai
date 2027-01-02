/**
 * The World's camera as the host's editing port asks for it (`WorldCamera`): frame a rectangle, zoom, read a ground point, all in
 * design units. It drives the stage's ONE rig (`rigOf`), so a flight eases, stops and honours reduced motion as every other does.
 */

import { WORLD_CAMERA, worldFrameBeside } from '@builderforce/agent-world/placement';
import { clampTo } from '@builderforce/agent-world/stage';
import { now, orbitDistanceFor, orbitPxPerWorld, rigOf } from '@builderforce/stage3d/kit';
import { U } from '../../../compute/tasks/placement/levelGeometry';
import type { GroundRect, WorldCamera } from '../../../viewSpec/worldEditing';
import type { StageBus } from '../../anchor/stageBus';
import { stagePickOf } from '../../interaction/stagePick';
import { enteringOf, overviewOf, type WholeGround } from './overview';
import { arrivedOnStage, forgetSurvey, noteSurvey } from './surveyed';

/** What is in view, as `WorldCamera.view` gives it. */
export type WorldView = ReturnType<WorldCamera['view']>;

/** A framed rectangle fills this share of the stage. */
const FILL = 0.8;
/** Nothing is framed closer than this ground width and depth, design units. */
const NEAREST = 6;

/** A flight to one place. It takes over from a survey that still waits for the stage's size (`surveyGround`), as the later of the two. */
function fly(bus: StageBus, x: number, z: number, pxPerUnit: number, y = 0): void {
    const rig = rigOf(bus);
    if (!rig || !(pxPerUnit > 0)) return;
    forgetSurvey(bus);
    rig.flyTo(x * U, z * U, pxPerUnit / U, now(), rig.motionMs, y * U);
    bus.invalidate();
}

/** Flies so the rectangle stands in the part of the stage a panel taking `panelShare` of it leaves free. */
export function focusGround(bus: StageBus, { x, z, width, depth, y }: GroundRect & { y?: number }, panelShare = 0): void {
    const rig = rigOf(bus);
    if (!rig) return;
    const pxPerUnit = Math.min((rig.width * (1 - Math.min(panelShare, 0.8))) / Math.max(NEAREST, width), rig.height / Math.max(NEAREST, depth)) * FILL;
    if (!(panelShare > 0)) { fly(bus, x, z, pxPerUnit, y); return; }
    const { fov, minimum, far } = WORLD_CAMERA;
    const distance = clampTo(orbitDistanceFor(pxPerUnit, fov, rig.height), minimum, far);
    const { target } = worldFrameBeside(x, z, distance, (rig.yaw * Math.PI) / 180, panelShare, rig.width / Math.max(1, rig.height));
    fly(bus, target[0], target[2], pxPerUnit, y);
}

/** Flies to lean over a stretch of ground, by default over the whole World (`overviewOf`); gives the view it lands on. */
export function surveyGround(bus: StageBus, ground: WholeGround, panelShare = 0, viewOver = overviewOf): WorldView | null {
    const rig = rigOf(bus), asked = { ground, viewOver, share: panelShare };
    // Nothing to fly yet: it is flown as soon as the stage has a size (`useWholeView`).
    if (!rig || !(rig.width > 0) || !(rig.height > 0)) { noteSurvey(bus, { ...asked, width: 0, height: 0, landing: null }); return null; }
    forgetSurvey(bus);
    // Only an orbit can lean over the World; a flat view shows the same ground from above.
    if (!rig.orbiting) { focusGround(bus, ground, panelShare); return null; }
    const { x, z, distance, yaw, pitch } = viewOver(ground, rig, panelShare);
    rig.flyOver([x * U, 0, z * U], distance * U, yaw, pitch, now(), rig.motionMs);
    if (rig.resting) noteSurvey(bus, { ...asked, width: rig.width, height: rig.height, landing: { ...rig.resting } });
    bus.invalidate();
    return { x, z, width: rig.width / orbitPxPerWorld({ distance, fov: WORLD_CAMERA.fov, height: rig.height }) };
}

/** `panelShare`: how much of the stage an open panel covers now; an area is entered beside it. */
export function worldCameraOf(bus: StageBus, panelShare?: () => number): WorldCamera {
    return {
        groundAt: (clientX, clientY) => {
            const at = stagePickOf(bus)?.groundAt(clientX, clientY);
            return at ? { x: at[0] / U, z: at[1] / U } : null;
        },
        focus: (rect) => focusGround(bus, rect),
        enter: (rect) => { surveyGround(bus, rect, panelShare?.(), enteringOf); },
        get arriving() { return arrivedOnStage(bus); },
        view: () => {
            const rig = rigOf(bus);
            if (!rig) return { x: 0, z: 0, width: 0 };
            const [x, z] = rig.orbiting ? [rig.currentOrbit.tx, rig.currentOrbit.tz] : [rig.current.cx, rig.current.cz];
            return { x: x / U, z: z / U, width: rig.width / Math.max(1e-6, rig.pxPerWorld) / U };
        },
        look: ({ x, z, width }) => { const rig = rigOf(bus); if (rig && width > 0) fly(bus, x, z, rig.width / width); },
        zoom: (factor) => { rigOf(bus)?.zoomBy(factor); bus.invalidate(); },
        fromAbove: () => { const rig = rigOf(bus); rig?.topView(now(), rig.motionMs); bus.invalidate(); },
    };
}
