/** regression: the camera can fly to a whole pose (where, how far, which way, how steep), and the person takes over from there. */
import { expect, it } from 'vitest';
import { TEST_MODEL } from './cameraModel.fixture';
import { RigController } from './rig';

const ORBIT = {
    home: { position: [0, 0, 0] as const, target: [0, 0, 0] as const, up: [0, 1, 0] as const },
    depth: { tilt: [5, 89] as [number, number], orbit: true },
    view: { yaw: 350, pitch: 40, distance: 100, fov: 40 },
};

function flown(distance: number): RigController {
    const rig = new RigController();
    rig.setCameraModel(TEST_MODEL);
    rig.setHome({ cx: 0, cz: 0, zoom: 1 }, ORBIT, 800, 600, 0, 0);
    rig.flyOver([3, 0, 7], distance, 0, 60, 0, 0);
    return rig;
}

it('regression: it lands on the pose asked for, turning the short way', () => {
    const { tx, tz, yaw, pitch, distance } = flown(180).currentOrbit;
    expect([tx, tz, yaw, distance]).toEqual([3, 7, 360, 180]);
    expect(pitch).toBeCloseTo(60, 6);
});

it('regression: a view farther out than the limit becomes the limit, so the person can come back to it', () => {
    const rig = flown(400);
    expect(rig.currentOrbit.distance).toBe(400);
    rig.zoomBy(2);
    expect(rig.currentOrbit.distance).toBe(200);
    rig.zoomBy(0.1);
    expect(rig.currentOrbit.distance).toBe(400);
});

it('regression: a flight that is sent elsewhere on its way goes on from where the camera is', () => {
    const rig = new RigController();
    rig.setCameraModel(TEST_MODEL);
    rig.setHome({ cx: 0, cz: 0, zoom: 1 }, ORBIT, 800, 600, 0, 0);
    rig.flyOver([100, 0, 0], 100, 0, 60, 0, 1000);
    rig.tick(300);
    const onItsWay = rig.currentOrbit.tx;
    expect(onItsWay).toBeLessThan(100);
    rig.flyOver([0, 0, 50], 100, 0, 60, 300, 1000);
    rig.tick(300);
    expect(rig.currentOrbit.tx).toBeCloseTo(onItsWay, 3);
    expect(rig.resting).toMatchObject({ tx: 0, tz: 50 });
});

it('regression: zooming in lets the lean go: near, the pitch is the distance\'s own', () => {
    const rig = flown(180);
    rig.zoomBy(180 / TEST_MODEL.solid);
    expect(rig.currentOrbit.pitch).toBeCloseTo(TEST_MODEL.pitchAt(TEST_MODEL.solid), 6);
});
