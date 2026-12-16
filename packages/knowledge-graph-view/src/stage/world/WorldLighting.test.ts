import { describe, expect, it } from 'vitest';
import { Color } from 'three';
import { SUN_POSITION, SUN_SHADOW } from '../lighting';
import { U } from '../../compute/tasks/placement/levelGeometry';
import { applyWorldLights, createWorldLights } from './WorldLighting';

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
        expect(lights.hemisphere.intensity).toBe(1.2);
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
