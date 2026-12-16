import { describe, expect, it } from 'vitest';
import { CANVAS_SURFACE_IDS, REVIEW_SITE_LANDMARKS, SURFACE_LANDMARKS, landmarkOfSurface } from './placeLandmarks';
import { isLandmarkKind } from '../stage/world/landmarks/landmarkSites';

describe('the shared place-landmark table', () => {
    it('regression: every canvas surface has its one landmark; an object with no surface lies flat as a card', () => {
        expect(Object.keys(SURFACE_LANDMARKS).sort()).toEqual([...CANVAS_SURFACE_IDS].sort());
        expect(landmarkOfSurface('site')).toBe('site');
        expect(landmarkOfSurface('play')).toBe('game');
        expect(landmarkOfSurface(null)).toBe('card');
        expect(landmarkOfSurface('toString')).toBe('card');
    });

    it('regression: the review site\'s places are landmarks the world stands up', () => {
        for (const kind of REVIEW_SITE_LANDMARKS) expect(isLandmarkKind(kind), kind).toBe(true);
    });
});
