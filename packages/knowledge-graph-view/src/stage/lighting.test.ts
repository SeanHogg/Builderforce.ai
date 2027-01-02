import { describe, expect, it } from 'vitest';
import { UniformsLib } from 'three';
import { FOG_FRAGMENT_GLSL, FOG_VERTEX_GLSL, STAGE_FOG, SUN_DIR, SUN_POSITION, fogRange, fogUniforms, stepFogLift } from './lighting';
import { markMaterial, sharedMarkUniforms } from './marks/shader';

const SQUARE = [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const;

describe('the stage light rig', () => {
    it('regression: the GLSL sun is the real light\'s position (the design\'s 22, 40, 18)', () => {
        expect(SUN_POSITION).toEqual([22, 40, 18]);
        expect(SUN_DIR).toBe(SUN_POSITION);
    });
});

describe('fogRange', () => {
    it('keeps the design\'s 90 / 220 band at its reference camera distance once lifted', () => {
        expect(fogRange(1, STAGE_FOG.reference, 1)).toEqual({ near: 90, far: 220 });
    });

    it('closes in to the loading band before the lift', () => {
        expect(fogRange(0, STAGE_FOG.reference, 1)).toEqual({ near: 24, far: 84 });
    });

    it('regression: stays at the design\'s own distances up to its farthest camera, and scales with the stage unit', () => {
        for (const distance of [25, 108, 120]) expect(fogRange(1, distance * 40, 40)).toEqual({ near: 90 * 40, far: 220 * 40 });
    });

    it('rides with a camera that looks from farther out than that', () => {
        expect(fogRange(1, 300 * 40, 40)).toEqual({ near: (90 + 180) * 40, far: (220 + 180) * 40 });
    });

    it('never puts the far plane at or before the near one', () => {
        const band = fogRange(0, 0, 1);
        expect(band.far).toBeGreaterThan(band.near);
    });
});

describe('stepFogLift', () => {
    it('eases toward clear and lands at 1', () => {
        const half = stepFogLift(0, 0.25, false);
        expect(half).toBeCloseTo(0.5);
        expect(stepFogLift(0.9995, 0.016, false)).toBe(1);
    });

    it('lands at once under reduced motion', () => {
        expect(stepFogLift(0, 0.001, true)).toBe(1);
    });
});

describe('the fog chunks', () => {
    it('are fresh copies of three\'s fog uniforms, never the shared ones', () => {
        const a = fogUniforms(), b = fogUniforms();
        expect(a.fogNear).not.toBe(UniformsLib.fog.fogNear);
        expect(a.fogNear).not.toBe(b.fogNear);
        expect(Object.keys(a).sort()).toEqual(Object.keys(UniformsLib.fog).sort());
    });

    it('apply only under USE_FOG (the world level)', () => {
        expect(FOG_VERTEX_GLSL).toContain('#ifdef USE_FOG');
        expect(FOG_FRAGMENT_GLSL).toContain('#ifdef USE_FOG');
        expect(FOG_FRAGMENT_GLSL).toContain('vec3 stageFog(vec3 c)');
    });

    it('regression: the code marks take part in the world fog', () => {
        const material = markMaterial(sharedMarkUniforms(), SQUARE, false);
        expect(material.fog).toBe(true);
        expect(material.uniforms.fogNear).toBeDefined();
        expect(material.uniforms.fogColor).toBeDefined();
        expect(material.vertexShader).toContain('stageFogDepth(mv)');
        expect(material.fragmentShader).toContain('stageFog(');
    });
});
