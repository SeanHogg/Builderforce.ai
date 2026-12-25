import { OrthographicCamera, PerspectiveCamera, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { aimCamera, RigController } from '@builderforce/stage3d/kit';
import { U } from '../../compute/tasks/placement/levelGeometry';
import type { AgentWorldRow } from '../../viewSpec/agentWorldTypes';
import { hqDesignOf } from '../world/hq/hqLayout';
import { LANDMARK_SITES } from '../world/landmarks/landmarkSites';
import { placeAnchors } from '../world/placeAnchors';
import { stageWorldCameraModel } from '../world/useWorldRig';
import { emptyLotScene } from './emptyLotScene';

/** The lot's rig as the stage homes it: the placement's rig, then the world camera model. */
function lotRig(width: number, height: number): RigController {
    const rig = new RigController();
    rig.setHome({ cx: 0, cz: 0, zoom: 1 }, emptyLotScene().placement.rig, width, height, 0, 0);
    rig.setCameraModel(stageWorldCameraModel(false, true));
    return rig;
}

/** Whether a real perspective camera at the rig's pose shows the ground point (stage units). */
function shows(rig: RigController, x: number, z: number): boolean {
    const camera = aimCamera(rig.pose(), rig.distance, new OrthographicCamera(), new PerspectiveCamera(), { width: rig.width, height: rig.height });
    const at = new Vector3(x, 0, z).project(camera);
    return Math.abs(at.x) <= 1 && Math.abs(at.y) <= 1 && Math.abs(at.z) <= 1;
}

const row = (landmark: NonNullable<AgentWorldRow['landmark']>): AgentWorldRow => ({ id: `canvas:${landmark}`, title: landmark, landmark });

describe('the empty lot opens on the design\'s view (M:1957)', () => {
    it('regression: it looks from distance 52 at (0, 0, -1), not from ~11 m round the HQ', () => {
        const rig = lotRig(1600, 900);
        expect(rig.distance).toBeCloseTo(52 * U);
        expect(rig.currentOrbit.tx).toBeCloseTo(0);
        expect(rig.currentOrbit.tz).toBeCloseTo(-U);
    });

    it('regression: Ops, Launch and the kiosks are in the opening view of a 16:9 stage', () => {
        // Knowledge (-25, 25) stands just past the left edge here, as it does in the mockup's own opening view: a pan away.
        const rig = lotRig(1600, 900);
        const anchors = placeAnchors([row('ops'), row('launch'), row('app'), row('terminal'), row('insights')], U);
        expect(anchors.map((anchor) => anchor.kind).sort()).toEqual(['app', 'insights', 'launch', 'ops', 'terminal']);
        for (const { id, position: [x, , z] } of anchors) expect(shows(rig, x, z), id).toBe(true);
    });

    it('regression: a pan reaches every landmark, however far out it stands', () => {
        for (const [kind, { home }] of Object.entries(LANDMARK_SITES)) {
            const rig = lotRig(1600, 900), x = home[0] * U, z = home[1] * U;
            const { tx, tz, yaw } = rig.currentOrbit, a = (yaw * Math.PI) / 180;
            // The drag that carries the target to (x, z): the inverse of the rig's ground pan.
            const dx = tx - x, dz = z - tz, px = rig.pxPerWorld;
            rig.groundPanBy((dx * Math.cos(a) + dz * Math.sin(a)) * px, (dx * Math.sin(a) - dz * Math.cos(a)) * px);
            expect(rig.currentOrbit.tx, kind).toBeCloseTo(x);
            expect(rig.currentOrbit.tz, kind).toBeCloseTo(z);
        }
    });

    it('a 360 px phone still opens on the whole HQ', () => {
        const rig = lotRig(360, 640);
        const { width, depth } = hqDesignOf(undefined).floor;
        for (const x of [-width / 2, width / 2]) for (const z of [-depth / 2, depth / 2]) expect(shows(rig, x * U, z * U), `${x},${z}`).toBe(true);
    });
});
