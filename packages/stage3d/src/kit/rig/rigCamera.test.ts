/**
 * WP-I: the rig's camera behaviours matched to the Agent World mockup — the camera model (zoom drives tilt, the mockup's
 * limits and rates), the eased flight, Flat as a fly-out, the third-person walk and `follow`. One `regression:` test per
 * changed behaviour; the plain orbit's own behaviour stays covered, unchanged, in `rig.test.ts`.
 */
import { describe, expect, it } from 'vitest';
import { TWEEN_MS } from '../tween';
import { TEST_MODEL } from './cameraModel.fixture';
import { ORBIT_DEG_PER_PX, RigController, WALK_PITCH, WHEEL_ZOOM } from './rig';

const ORBIT = {
    home: { position: [0, 0, 0] as const, target: [0, 0, 0] as const, up: [0, 1, 0] as const },
    depth: { tilt: [5, 89] as [number, number], orbit: true },
    view: { yaw: 0, pitch: 40, distance: 100, fov: 40 },
};
const GROUND = { home: { position: [0, 1000, 0] as const, target: [0, 0, 0] as const, up: [0, 0, -1] as const }, depth: { tilt: [0, 60] as [number, number], orbit: false } };

function orbitRig(model = true): RigController {
    const rig = new RigController();
    if (model) rig.setCameraModel(TEST_MODEL);
    rig.setHome({ cx: 0, cz: 0, zoom: 1 }, ORBIT, 800, 600, 0, 0);
    return rig;
}

/** Ticks at 60 fps from `start` until the rig asks for no more frames (or `max` frames); returns the last tick's time. */
function settle(rig: RigController, start = 0, max = 600): number {
    let t = start, frames = 0;
    while (rig.tick(t) && frames++ < max) t += 1000 / 60;
    return t;
}

describe('the camera model (zoom drives tilt)', () => {
    it('regression: the home rests at the pitch its distance implies', () => {
        const rig = orbitRig();
        expect(rig.currentOrbit.distance).toBe(100);
        expect(rig.currentOrbit.pitch).toBeCloseTo(TEST_MODEL.pitchAt(100), 12);
    });

    it('regression: adopting a model after the home re-pitches at once; dropping it restores the plain drag', () => {
        const rig = orbitRig(false);
        expect(rig.currentOrbit.pitch).toBe(40);
        rig.setCameraModel(TEST_MODEL);
        expect(rig.currentOrbit.pitch).toBeCloseTo(TEST_MODEL.pitchAt(100), 12);
        rig.setCameraModel(null);
        const before = rig.currentOrbit.pitch;
        rig.orbitBy(0, 10);
        expect(rig.currentOrbit.pitch).toBeCloseTo(before + 10 * ORBIT_DEG_PER_PX, 12);
    });

    it('regression: the wheel dollies inside the model\'s limits and the pitch follows the distance', () => {
        const rig = orbitRig();
        rig.zoomBy(1000);
        expect(rig.currentOrbit.distance).toBe(10);
        expect(rig.currentOrbit.pitch).toBe(30);
        rig.zoomBy(1 / 1000);
        expect(rig.currentOrbit.distance).toBe(200);
        expect(rig.currentOrbit.pitch).toBe(80);
    });

    it('regression: a drag turns and leans at the model\'s rates, the lean held to its limit', () => {
        const rig = orbitRig();
        const rest = TEST_MODEL.pitchAt(100);
        rig.orbitBy(10, 40);
        expect(rig.currentOrbit.yaw).toBeCloseTo(-10 * TEST_MODEL.turnDegPerPx, 12);
        expect(rig.currentOrbit.pitch).toBeCloseTo(rest + 40 * TEST_MODEL.leanDegPerPx, 12);
        rig.orbitBy(0, 10_000);
        expect(rig.currentOrbit.pitch).toBeCloseTo(Math.min(88, rest + 30), 12);
        rig.zoomBy(1000); // the lean rides along with a zoom
        expect(rig.currentOrbit.pitch).toBe(60);
        rig.fit(0, 0); // Fit lets the lean go
        expect(rig.currentOrbit.pitch).toBeCloseTo(rest, 12);
    });

    it('regression: the wheel zooms at the model\'s rate (the plain rig keeps its own)', () => {
        expect(orbitRig(false).wheelRate).toBe(WHEEL_ZOOM);
        expect(orbitRig().wheelRate).toBe(TEST_MODEL.wheelRate);
    });

    it('regression: the extrude sinks with the pitch by the model\'s own curve', () => {
        const rig = orbitRig();
        expect(rig.depthUniform).toBe(1);
        rig.zoomBy(1 / 1000);
        expect(rig.depthUniform).toBe(0.1);
    });
});

describe('fly-to (the mockup\'s eased flight)', () => {
    it('regression: under a model a flight is fast off the mark and lands exactly on the rested pose', () => {
        const rig = orbitRig();
        rig.dollyTo(200, 1000);
        expect(rig.tweening).toBe(true);
        rig.tick(1000);
        rig.tick(1000 + TWEEN_MS * 0.25);
        // The shared cubic would be about 4% of the way (distance ≈ 104); the mockup's approach is past 70%.
        expect(rig.currentOrbit.distance).toBeGreaterThan(150);
        expect(rig.tick(1000 + TWEEN_MS)).toBe(false);
        expect(rig.currentOrbit.distance).toBe(200);
        expect(rig.currentOrbit.pitch).toBeCloseTo(80, 9);
    });

    it('regression: reduced motion (0 ms) jumps; a target re-aims the camera', () => {
        const rig = orbitRig();
        rig.dollyTo(50, 0, 0, [5, 0, -5]);
        expect(rig.tweening).toBe(false);
        expect(rig.currentOrbit).toMatchObject({ tx: 5, tz: -5, distance: 50 });
        expect(rig.currentOrbit.pitch).toBeCloseTo(TEST_MODEL.pitchAt(50), 12);
    });

    it('regression: a flight is clamped to the model\'s limits and resets a lean', () => {
        const rig = orbitRig();
        rig.orbitBy(0, 40);
        rig.dollyTo(5, 0, 0);
        expect(rig.currentOrbit.distance).toBe(10);
        expect(rig.currentOrbit.pitch).toBe(30);
    });
});

describe('Flat under a camera model (tilt to top-down)', () => {
    it('regression: Flat flies out to the far distance (top-down, heights sunk); 3D flies back in; Fit keeps the choice', () => {
        const rig = orbitRig();
        rig.setFlat(true, 1000);
        expect(rig.tweening).toBe(true);
        settle(rig, 1000);
        expect(rig.currentOrbit.distance).toBe(200);
        expect(rig.currentOrbit.pitch).toBeCloseTo(80, 9);
        expect(rig.depthUniform).toBe(0.1);
        rig.fit(0, 0);
        expect(rig.currentOrbit.distance).toBe(200);
        rig.setFlat(false, 2000, 0);
        expect(rig.currentOrbit.distance).toBe(50);
        expect(rig.currentOrbit.pitch).toBeCloseTo(TEST_MODEL.pitchAt(50), 12);
        expect(rig.depthUniform).toBe(1);
    });

    it('regression: a new placement while Flat homes at the far distance', () => {
        const rig = orbitRig();
        rig.setFlat(true, 0, 0);
        rig.setHome({ cx: 0, cz: 0, zoom: 1 }, ORBIT, 800, 600, 10, 0);
        expect(rig.currentOrbit.distance).toBe(200);
    });
});

describe('the third-person walk', () => {
    it('regression: Walk pitches to the mockup\'s walking pitch and exposes the walker at the target, facing the heading', () => {
        const rig = orbitRig(false);
        expect(rig.walker).toBeNull();
        rig.walkView(0, 0, 30);
        expect(rig.currentOrbit.pitch).toBeCloseTo(WALK_PITCH, 12);
        expect(rig.currentOrbit.distance).toBe(30);
        expect(rig.walker).toEqual({ x: 0, z: 0, heading: 0, moving: false });
        rig.walkerMoving = true;
        expect(rig.walker?.moving).toBe(true);
    });

    it('regression: while walking a drag only turns (and the walker with it); the wheel and a dolly rest', () => {
        for (const model of [false, true]) {
            const rig = orbitRig(model);
            rig.walkView(0, 0, 30);
            const pitch = rig.currentOrbit.pitch;
            rig.orbitBy(10, 500);
            expect(rig.currentOrbit.pitch).toBe(pitch);
            expect(rig.walker?.heading).toBeCloseTo(-10 * (model ? TEST_MODEL.turnDegPerPx : ORBIT_DEG_PER_PX), 12);
            rig.zoomBy(2);
            rig.dollyTo(100, 0, 0);
            expect(rig.currentOrbit.distance).toBe(30);
        }
    });

    it('regression: leaving the walk drops the walker and gives the wheel back', () => {
        const rig = orbitRig(false);
        rig.walkView(0, 0, 30);
        rig.walkerMoving = true;
        rig.endWalk();
        expect(rig.walker).toBeNull();
        expect(rig.walkerMoving).toBe(false);
        rig.zoomBy(2);
        expect(rig.currentOrbit.distance).toBe(15);
    });
});

describe('follow(target)', () => {
    it('closes on a moving target frame by frame and stops asking for frames once caught', () => {
        const rig = orbitRig();
        const pose = { x: 20, y: 0, z: -10 };
        rig.follow(() => pose);
        expect(rig.following).toBe(true);
        expect(rig.tick(0)).toBe(true);
        expect(rig.currentOrbit.tx).toBeGreaterThan(0);
        expect(rig.currentOrbit.tx).toBeLessThan(20);
        const last = settle(rig, 16);
        expect(rig.currentOrbit.tx).toBeCloseTo(20, 1);
        expect(rig.currentOrbit.tz).toBeCloseTo(-10, 1);
        pose.x = 30; // it moved: the camera goes after it
        expect(rig.tick(last + 1000 / 60)).toBe(true);
        expect(rig.following).toBe(true);
    });

    it('turns behind a heading and holds the asked distance and pitch', () => {
        const rig = orbitRig(false);
        rig.follow(() => ({ x: 0, y: 1, z: 0, heading: 90 }), { distance: 20, pitch: 30 });
        settle(rig);
        expect(rig.currentOrbit.yaw).toBeCloseTo(90, 1);
        expect(rig.currentOrbit.distance).toBeCloseTo(20, 1);
        expect(rig.currentOrbit.pitch).toBeCloseTo(30, 1);
        expect(rig.currentOrbit.ty).toBeCloseTo(1, 2);
    });

    it('regression: reduced motion (motionMs 0) snaps to the target in one frame', () => {
        const rig = orbitRig();
        rig.motionMs = 0;
        rig.follow(() => ({ x: 7, y: 0, z: 3 }));
        expect(rig.tick(0)).toBe(false);
        expect(rig.currentOrbit).toMatchObject({ tx: 7, tz: 3 });
    });

    it('ends when the target is gone, on follow(null), and when the person pans, slides, fits or flies', () => {
        let alive = true;
        const rig = orbitRig();
        rig.follow(() => (alive ? { x: 1, y: 0, z: 1 } : null));
        alive = false;
        expect(rig.tick(0)).toBe(false);
        expect(rig.following).toBe(false);
        const target = () => ({ x: 1, y: 0, z: 1 });
        for (const leave of [
            (r: RigController) => r.follow(null),
            (r: RigController) => r.slideBy(5, 0),
            (r: RigController) => r.groundPanBy(5, 0),
            (r: RigController) => r.fit(0, 0),
            (r: RigController) => r.flyTo(0, 0, 1, 0, 0),
            (r: RigController) => r.dollyTo(50, 0, 0, [0, 0, 0]),
            (r: RigController) => r.centreOn(0, 0),
        ]) {
            rig.follow(target);
            leave(rig);
            expect(rig.following).toBe(false);
        }
    });

    it('keeps following through a turn, a zoom and a plain dolly', () => {
        const rig = orbitRig();
        rig.follow(() => ({ x: 1, y: 0, z: 1 }));
        rig.orbitBy(10, 0);
        rig.zoomBy(2);
        rig.dollyTo(80, 0, 0);
        expect(rig.following).toBe(true);
    });

    it('a ground view follows on the ground', () => {
        const rig = new RigController();
        rig.setHome({ cx: 0, cz: 0, zoom: 1 }, GROUND, 800, 600, 0, 0);
        rig.follow(() => ({ x: 40, y: 0, z: 30 }));
        settle(rig);
        expect(rig.current.cx).toBeCloseTo(40, 0);
        expect(rig.current.cz).toBeCloseTo(30, 0);
    });
});
