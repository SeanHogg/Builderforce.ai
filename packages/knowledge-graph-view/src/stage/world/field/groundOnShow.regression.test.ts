/** The ground a view would show: the same ground the stage's real rig shows once it has flown there. */
import { describe, expect, it } from 'vitest';
import { bindRig, now, RigController } from '@builderforce/stage3d/kit';
import { U } from '../../../compute/tasks/placement/levelGeometry';
import { emptyLotScene } from '../../agents/emptyLotScene';
import { StageBus } from '../../anchor/stageBus';
import { HUD_PX } from '../signs/keepOnStage';
import { stageWorldCameraModel } from '../useWorldRig';
import { groundMeets, groundOnShow } from './groundOnShow';
import { worldCameraOf } from './worldCamera';

const STAGE = { width: 1000, height: 600 };
const VIEW = { x: 80, z: 5, width: 20 };

/** The World's rig, homed and modelled as the stage does it, after `WorldCamera.look` has landed. */
function rigLookingAt(view: typeof VIEW): RigController {
    const bus = new StageBus(), rig = new RigController();
    rig.setHome({ cx: 0, cz: 0, zoom: 1 }, emptyLotScene().placement.rig, STAGE.width, STAGE.height, 0, 0);
    rig.setCameraModel(stageWorldCameraModel(false, true));
    rig.motionMs = 0;
    bindRig(bus, rig);
    worldCameraOf(bus).look(view);
    rig.tick(now());
    return rig;
}

describe('regression: what a stored view shows is known before the camera flies', () => {
    it.each([
        ['near', VIEW],
        ['held at the nearest', { ...VIEW, width: 2 }],
        ['held at the farthest', { ...VIEW, width: 900 }],
    ])('regression: its corners stand in the corners of the real rig\'s stage, under the HUD row: %s', (_name, view) => {
        const projector = rigLookingAt(view).projector(), at = new Float64Array(2);
        const corners = groundOnShow(view, STAGE).map(({ x, z }) => { projector.project(x * U, 0, z * U, at); return [...at]; });
        // The distance, the lean and the turn all have to be the rig's own for the four to land.
        [[0, HUD_PX], [STAGE.width, HUD_PX], [STAGE.width, STAGE.height], [0, STAGE.height]].forEach(([x, y], i) => {
            expect(corners[i]![0]).toBeCloseTo(x!, 3);
            expect(corners[i]![1]).toBeCloseTo(y!, 3);
        });
    });

    it('holds what stands in it, what reaches into it, and what is larger than it, and nothing beside it', () => {
        const ground = groundOnShow(VIEW, STAGE);
        expect(groundMeets(ground, { x: 80, z: 5, width: 1, depth: 1 })).toBe(true);
        expect(groundMeets(ground, { x: 80, z: 5, width: 400, depth: 400 })).toBe(true);
        expect(groundMeets(ground, { x: 110, z: 5, width: 50, depth: 2 })).toBe(true);
        expect(groundMeets(ground, { x: 120, z: 5, width: 4, depth: 4 })).toBe(false);
    });
});
