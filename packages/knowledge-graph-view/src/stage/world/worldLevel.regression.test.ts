import { describe, expect, it } from 'vitest';
import { emptyLotScene } from '../agents/emptyLotScene';
import { isWorldLevel, worldCanvasProps, worldQuality } from './worldQuality';

describe('the world level decides the lit canvas (mockup M:1518-1545)', () => {
    it('regression: a fresh session\'s empty lot places the WORLD level, so it is lit like a repository', () => {
        const placement = emptyLotScene().placement;
        expect(isWorldLevel(placement)).toBe(true);
        // NoToneMapping (the design sets none) and the sun's soft shadows on a capable device.
        expect(worldCanvasProps(isWorldLevel(placement), worldQuality({ reducedMotion: false }))).toEqual({ shadows: 'percentage', flat: true });
    });

    it('no placement, another camera or a drilled level is not the world level', () => {
        const placement = emptyLotScene().placement;
        expect(isWorldLevel(null)).toBe(false);
        expect(isWorldLevel(undefined)).toBe(false);
        const parts = placement.cacheKey.split('|');
        parts[1] = 'map';
        expect(isWorldLevel({ ...placement, cacheKey: parts.join('|') })).toBe(false);
        expect(isWorldLevel({ ...placement, level: { ...placement.level!, level: 'layer' } })).toBe(false);
    });
});
