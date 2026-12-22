import { describe, expect, it } from 'vitest';
import { Color } from 'three';
import { WORLD_CAMERA } from '@builderforce/agent-world/placement';
import { MAX_FOG_STEP_S, OPEN_FOG, STAGE_FOG, SUN_POSITION, SUN_SHADOW, fogRange, poseDistance, stepWorldFog } from '../lighting';
import { U } from '../../compute/tasks/placement/levelGeometry';
import { FOG_FRAME_PRIORITY, applyWorldLights, createWorldFog, createWorldLights } from './WorldLighting';

const COLORS = { sky: 'rgb(255, 255, 255)', skyGround: 'rgb(68, 85, 102)', sun: 'rgb(255, 255, 255)' };

describe('the world light rig', () => {
    it('poses the sun at the design\'s position with a ±45 shadow frustum, in stage units', () => {
        const { sun } = createWorldLights();
        expect(sun.position.toArray()).toEqual(SUN_POSITION.map((v) => v * U));
        expect(sun.shadow.camera.left).toBe(-SUN_SHADOW.extent * U);
        expect(sun.shadow.camera.top).toBe(SUN_SHADOW.extent * U);
        expect(sun.shadow.camera.far).toBe(SUN_SHADOW.far * U);
    });

    it('takes the theme intensities from worldPalette', () => {
        const lights = createWorldLights();
        applyWorldLights(lights, COLORS, 'dark', 2048);
        expect(lights.hemisphere.intensity).toBe(1.45);
        expect(lights.sun.intensity).toBe(1.7);
        applyWorldLights(lights, COLORS, 'light', 2048);
        expect(lights.hemisphere.intensity).toBe(1.3);
        expect(lights.sun.intensity).toBe(1.9);
        expect(lights.hemisphere.groundColor.equals(new Color(COLORS.skyGround))).toBe(true);
    });

    it('regression: the world sun casts at the quality\'s map size, and never without shadows', () => {
        const lights = createWorldLights();
        applyWorldLights(lights, COLORS, 'dark', 1024);
        expect(lights.sun.castShadow).toBe(true);
        expect(lights.sun.shadow.mapSize.x).toBe(1024);
        applyWorldLights(lights, COLORS, 'dark', 0);
        expect(lights.sun.castShadow).toBe(false);
    });
});

describe('the world fog', () => {
    // A camera at the design's opening distance (52 mockup units), in stage units.
    const DISTANCE = STAGE_FOG.reference * U;

    it('regression: a fresh world fog hides nothing before its first band (three\'s 1 … 1000 default fogged the whole world)', () => {
        const fog = createWorldFog('rgb(13, 16, 20)');
        expect(fog.near).toBe(OPEN_FOG.near);
        expect(fog.far).toBe(OPEN_FOG.far);
        expect(fog.near).toBeGreaterThan(WORLD_CAMERA.far * U * 20);
    });

    it('regression: with no rig pose yet the fog stays open and asks for the frame that brings one', () => {
        const fog = createWorldFog('rgb(13, 16, 20)');
        const lift = { current: 0 };
        expect(stepWorldFog(fog, lift, poseDistance(null), 1 / 60, false, U)).toBe(true);
        expect(fog.near).toBe(OPEN_FOG.near);
        expect(lift.current).toBe(0);
    });

    it('regression: after the first world show the fog opens fully on its own frame requests alone', () => {
        const fog = createWorldFog('rgb(13, 16, 20)');
        const lift = { current: 0 };
        let frames = 0;
        // Nothing else invalidates: the next frame runs only while the fog itself asks for one.
        while (stepWorldFog(fog, lift, DISTANCE, 1 / 60, false, U)) {
            frames += 1;
            expect(frames).toBeLessThan(1000);
        }
        expect(lift.current).toBe(1);
        expect(fog).toMatchObject(fogRange(1, DISTANCE, U));
        // Everything at the camera's target is clear of the fog.
        expect(fog.near).toBeGreaterThan(DISTANCE);
    });

    it('regression: a long idle between on-demand frames steps the lift at most MAX_FOG_STEP_S', () => {
        const fog = createWorldFog('rgb(13, 16, 20)');
        const lift = { current: 0 };
        stepWorldFog(fog, lift, DISTANCE, 10, false, U);
        expect(lift.current).toBeCloseTo(MAX_FOG_STEP_S * 2);
    });

    it('regression: the band reads this frame\'s pose, between the rig (priority 0) and the stage draw (priority 1)', () => {
        expect(FOG_FRAME_PRIORITY).toBeGreaterThan(0);
        expect(FOG_FRAME_PRIORITY).toBeLessThan(1);
        expect(poseDistance({ position: [0, 30, 40], target: [0, 0, 0] })).toBe(50);
    });

    it('regression: reduced motion lands the lift on the first band and asks for no more frames', () => {
        const fog = createWorldFog('rgb(13, 16, 20)');
        const lift = { current: 0 };
        expect(stepWorldFog(fog, lift, DISTANCE, 1 / 60, true, U)).toBe(false);
        expect(fog).toMatchObject(fogRange(1, DISTANCE, U));
    });
});
