import { describe, expect, it } from 'vitest';
import { placementCamera } from '@builderforce/stage3d/kit';
import { placementCacheKey, type PlacementReq } from './request';

const req = (camera: PlacementReq['camera']): PlacementReq => ({ graph: 1, generation: 3, camera, drill: 'package:api', unfolded: null, pins: [], pathId: null, viewportBand: 2, lod: 0 });

describe('placementCamera', () => {
    it('regression: reads back the camera the cache key was written with (either World id reads as world)', () => {
        for (const camera of ['world', '3d', 'graph', 'sequence'] as const) {
            expect(placementCamera({ cacheKey: placementCacheKey('3', req(camera)) })).toBe(camera);
        }
        expect(placementCamera({ cacheKey: placementCacheKey('3', req('map')) })).toBe('world');
    });

    it('is empty for a key that names no camera', () => {
        expect(placementCamera({ cacheKey: '' })).toBe('');
        expect(placementCamera({ cacheKey: 'diagram:flow:3' })).toBe('');
    });
});
