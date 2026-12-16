import { describe, expect, it } from 'vitest';
import { SUN_SHADOW } from '../lighting';
import { STAGE_GL, readWorldDevice, worldCanvasProps, worldQuality } from './worldQuality';

describe('worldQuality', () => {
    it('gives a capable device the design\'s 2048² shadow map', () => {
        expect(worldQuality({ reducedMotion: false, cores: 8, memoryGb: 8 })).toEqual({ shadows: true, shadowMapSize: SUN_SHADOW.mapSize });
        expect(worldQuality({ reducedMotion: false })).toEqual({ shadows: true, shadowMapSize: 2048 });
    });

    it('halves the map on a modest device', () => {
        expect(worldQuality({ reducedMotion: false, cores: 4, memoryGb: 8 }).shadowMapSize).toBe(1024);
        expect(worldQuality({ reducedMotion: false, cores: 8, memoryGb: 4 }).shadowMapSize).toBe(1024);
    });

    it('turns shadows off on low power, Save-Data or reduced motion', () => {
        const off = { shadows: false, shadowMapSize: 0 };
        expect(worldQuality({ reducedMotion: false, cores: 2 })).toEqual(off);
        expect(worldQuality({ reducedMotion: false, memoryGb: 1 })).toEqual(off);
        expect(worldQuality({ reducedMotion: false, saveData: true })).toEqual(off);
        expect(worldQuality({ reducedMotion: true, cores: 16, memoryGb: 16 })).toEqual(off);
    });

    it('reads the device without throwing', () => {
        expect(readWorldDevice(true).reducedMotion).toBe(true);
    });
});

describe('regression: world placement turns on the lit renderer', () => {
    it('shadows on and no tone mapping at the world level; other views keep the default canvas', () => {
        const capable = { shadows: true, shadowMapSize: 2048 };
        expect(worldCanvasProps(true, capable)).toEqual({ shadows: 'percentage', flat: true });
        expect(worldCanvasProps(false, capable)).toEqual({ shadows: false, flat: false });
        expect(worldCanvasProps(true, { shadows: false, shadowMapSize: 0 })).toEqual({ shadows: false, flat: true });
    });

    it('the stage canvas anti-aliases (it rendered the lit meshes aliased before)', () => {
        expect(STAGE_GL.antialias).toBe(true);
        expect(STAGE_GL.alpha).toBe(true);
    });
});
