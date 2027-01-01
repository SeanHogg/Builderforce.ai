/** regression: trees, lamps and roads leave a session's ground free. */
import { expect, it } from 'vitest';
import { sceneryLayout } from './sceneryLayout';
import { TOWN_SITES } from './townSites';

it('regression: nothing stands on ground a session has taken, and the rest stays as it was', () => {
    const open = sceneryLayout('full'), tree = open.find(({ tone }) => tone === 'pine')!;
    const { make, run } = TOWN_SITES;
    const taken = [
        { x: tree.x - 8, y: tree.z - 8, w: 16, h: 16 },
        { x: (make.x + run.x) / 2 - 4, y: (make.z + run.z) / 2 - 2, w: 8, h: 4 },
    ];
    const on = (solids: typeof open) => solids.filter(({ x, z }) => taken.some((rect) => x > rect.x && x < rect.x + rect.w && z > rect.y && z < rect.y + rect.h));
    expect(on(open).length).toBeGreaterThan(0);
    const cleared = sceneryLayout('full', taken);
    expect(on(cleared)).toEqual([]);
    expect(cleared.filter(({ tone }) => tone === 'pine').length).toBeGreaterThan(0);
});
