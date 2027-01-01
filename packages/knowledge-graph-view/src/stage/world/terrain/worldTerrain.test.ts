import { describe, expect, it } from 'vitest';
import { fixedSites, isDryLand, WORLD_BOUNDS } from './worldTerrain';
import { TOWN_IDS, TOWN_SITES } from './townSites';

describe('the ground of the World', () => {
    it('is dry at the HQ and in every town, and sea beyond the coast', () => {
        expect(isDryLand(0, 0)).toBe(true);
        for (const id of TOWN_IDS) expect(isDryLand(TOWN_SITES[id].x, TOWN_SITES[id].z), id).toBe(true);
        const { x, y, w, h } = WORLD_BOUNDS;
        for (const [cx, cz] of [[x, y], [x + w, y], [x, y + h], [x + w, y + h]] as const) expect(isDryLand(cx, cz)).toBe(false);
        expect(isDryLand(x - 1, 0)).toBe(false);
        expect(isDryLand(0, y + h + 1)).toBe(false);
    });

    it('keeps every fixed site inside its bounds', () => {
        for (const { id, rect } of fixedSites()) {
            expect(rect.x >= WORLD_BOUNDS.x && rect.x + rect.w <= WORLD_BOUNDS.x + WORLD_BOUNDS.w, id).toBe(true);
            expect(rect.y >= WORLD_BOUNDS.y && rect.y + rect.h <= WORLD_BOUNDS.y + WORLD_BOUNDS.h, id).toBe(true);
        }
    });

    it('has a fixed site for the HQ and each town, and no two of them share ground', () => {
        const sites = fixedSites();
        expect(sites.map(({ id }) => id)).toEqual(expect.arrayContaining([...TOWN_IDS, 'hq']));
        const shared = sites.flatMap((a, i) => sites.slice(i + 1)
            .filter((b) => a.rect.x < b.rect.x + b.rect.w - 1e-6 && b.rect.x < a.rect.x + a.rect.w - 1e-6 && a.rect.y < b.rect.y + b.rect.h - 1e-6 && b.rect.y < a.rect.y + a.rect.h - 1e-6)
            .map((b) => `${a.id} / ${b.id}`));
        expect(shared).toEqual([]);
    });
});
