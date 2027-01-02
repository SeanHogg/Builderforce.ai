import { describe, expect, it } from 'vitest';
import { ATLAS_MOST, ICON_SIZES, iconAtlas, iconFaces, iconSpot } from './iconAtlas';

describe('the atlas of icons', () => {
    it('has a cell for each icon, none over another, all inside it', () => {
        for (const count of [1, 2, 5, 49]) {
            const atlas = iconAtlas(count), spots = Array.from({ length: count }, (_, i) => iconSpot(atlas, i)!);
            expect(atlas.icon).toBe(ICON_SIZES[0]);
            spots.forEach(({ x, y }, i) => {
                expect(Math.min(x, y)).toBeGreaterThan(0);
                expect(x + atlas.icon).toBeLessThan(atlas.width);
                expect(y + atlas.icon).toBeLessThan(atlas.height);
                for (const next of spots.slice(i + 1)) expect(Math.max(Math.abs(next.x - x), Math.abs(next.y - y))).toBeGreaterThan(atlas.icon);
            });
        }
    });

    it('never grows over its most: more icons are painted smaller, in whole px', () => {
        let last: number = ICON_SIZES[0];
        for (const count of [49, 50, 225, 226, 900, 3600, 100_000]) {
            const atlas = iconAtlas(count);
            expect(Math.max(atlas.width, atlas.height)).toBeLessThanOrEqual(ATLAS_MOST);
            expect(atlas.icon).toBeLessThanOrEqual(last);
            expect(Number.isInteger(atlas.width) && Number.isInteger(atlas.height)).toBe(true);
            last = atlas.icon;
        }
        expect(iconAtlas(50).icon).toBe(ICON_SIZES[1]);
    });

    it('has no cell for an icon it does not hold', () => {
        expect(iconSpot(iconAtlas(4), -1)).toBeNull();
        expect(iconSpot(iconAtlas(4), 4)).toBeNull();
    });
});

describe('the faces', () => {
    it('stand where they are told and show the whole of their own icon, the right way up', () => {
        const atlas = iconAtlas(4), { position, uv, index } = iconFaces(atlas, [{ x: 10, y: 5, z: 2, size: 2, icon: 0 }, { x: 20, y: 5, z: 2, size: 2, icon: 3 }]);
        expect([...position.slice(12, 24)]).toEqual([19, 4, 2, 21, 4, 2, 21, 6, 2, 19, 6, 2]);
        expect([...index.slice(6)]).toEqual([4, 5, 6, 4, 6, 7]);
        const spot = iconSpot(atlas, 3)!, [west, foot, east, , , top] = uv.slice(8);
        expect(west! * atlas.width).toBeCloseTo(spot.x);
        expect(east! * atlas.width).toBeCloseTo(spot.x + atlas.icon);
        expect((1 - top!) * atlas.height).toBeCloseTo(spot.y);
        expect((1 - foot!) * atlas.height).toBeCloseTo(spot.y + atlas.icon);
    });

    it('leave out one whose icon is not in the atlas', () => {
        expect(iconFaces(iconAtlas(1), [{ x: 0, y: 0, z: 0, size: 1, icon: -1 }]).index).toHaveLength(0);
    });
});
