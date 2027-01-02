/** The connections as streets: a bed under a road, a line along each edge, a broken one down the middle and an arrow at its end. */
import { describe, expect, it } from 'vitest';
import type { WorldObjectEdge } from '../../../viewSpec/worldEditing';
import { edgeCurve } from './edgePaths';
import { PLATFORM } from './objects/modelParts';
import { Ribbons, toneOf } from './ribbons';
import { drawStreets, streetScale, type Street } from './streets';

const colors = { streetBed: '#010101', street: '#020202', streetEdge: '#030303', streetDash: '#040404', streetArrow: '#050505', worldFocus: '#060606' };
const PLATFORM_BOX = { x: 0, z: 0, width: PLATFORM.width, depth: PLATFORM.depth };
type Name =keyof typeof colors;
const box = (x: number, z: number, width = 3.7, depth = 3.3) => ({ x, z, width, depth });
const street = (style: Partial<WorldObjectEdge> = {}, z = 0): Street =>
    ({ curve: edgeCurve(box(0, z), box(30, z), true)!, scale: 1, edge: { id: `e${z}`, from: 'a', to: 'b', label: '', ...style } });

/** The points painted in each colour: which they are in the drawing, how far to the side, and how strong. */
function drawn(...streets: Street[]) {
    const ribbons = new Ribbons();
    drawStreets(ribbons, streets, 0.05, colors);
    return (name: Name) => {
        const [tone] = toneOf(colors[name]), points: { i: number; z: number; alpha: number }[] = [];
        for (let i = 0; i < ribbons.positions.length / 3; i += 1) {
            if (Math.abs(ribbons.tones[i * 4]! - tone) < 1e-6) points.push({ i, z: Math.abs(ribbons.positions[i * 3 + 2]!), alpha: ribbons.tones[i * 4 + 3]! });
        }
        return points;
    };
}
const widest = (points: { z: number }[]) => Math.max(...points.map(({ z }) => z));

describe('a street', () => {
    it('regression: has its bed past the road, and its edge lines on the road', () => {
        const of = drawn(street());
        expect(widest(of('streetBed'))).toBeGreaterThan(widest(of('street')));
        expect(widest(of('streetEdge'))).toBeLessThan(widest(of('street')));
        expect(Math.min(...of('streetEdge').map(({ z }) => z))).toBeGreaterThan(widest(of('streetDash')));
        expect(of('streetArrow').length).toBeGreaterThan(0);
    });

    it('regression: two that cross meet in one crossing: no bed lies over a road', () => {
        const of = drawn(street(), street({}, 5));
        expect(Math.max(...of('streetBed').map(({ i }) => i))).toBeLessThan(Math.min(...of('street').map(({ i }) => i)));
        expect(Math.max(...of('street').map(({ i }) => i))).toBeLessThan(Math.min(...of('streetEdge').map(({ i }) => i)));
    });

    it('regression: keeps the style a person chose: no ends, and broken edges for a broken line', () => {
        expect(drawn(street({ ends: 'none' }))('streetArrow')).toEqual([]);
        expect(drawn(street({ dash: 'dashed' }))('streetEdge').length).toBeGreaterThan(drawn(street())('streetEdge').length);
    });

    describe('its ends', () => {
        /** Each arm of the heads, from its back to its point, along the street (x) and across it (z). */
        const arms = (style: Partial<WorldObjectEdge>, curve = street().curve, scale = 1) => {
            const ribbons = new Ribbons(), [tone] = toneOf(colors.streetArrow), found: { back: [number, number]; tip: [number, number] }[] = [];
            drawStreets(ribbons, [{ ...street(style), curve, scale }], 0.05, colors);
            const middle = (i: number): [number, number] => [0, 2].map((axis) => (ribbons.positions[i * 3 + axis]! + ribbons.positions[i * 3 + 3 + axis]!) / 2) as [number, number];
            for (let i = 0; i < ribbons.positions.length / 3; i += 4) if (Math.abs(ribbons.tones[i * 4]! - tone) < 1e-6) found.push({ back: middle(i), tip: middle(i + 2) });
            return found;
        };
        const end = street().curve.b.x, start = street().curve.a.x;

        it('regression: an arrow is the design\'s chevron: two arms on the road that meet before its end and point along it', () => {
            const found = arms({});
            expect(found).toHaveLength(2);
            for (const { back, tip } of found) {
                expect(tip[0]).toBeCloseTo(end - 0.95);
                expect(tip[1]).toBeCloseTo(0);
                expect(back[0]).toBeLessThan(tip[0]);
                expect(Math.hypot(tip[0] - back[0], tip[1] - back[1])).toBeCloseTo(0.33, 2);
            }
            expect(found[0]!.back[1]).toBeCloseTo(-found[1]!.back[1]);
        });

        it('regression: one drawn with an open end has a larger head whose point is at the object', () => {
            const found = arms({ ends: 'open' }), [chevron] = arms({});
            expect(found).toHaveLength(2);
            for (const { back, tip } of found) {
                expect(tip[0]).toBeCloseTo(end);
                expect(back[0]).toBeLessThan(tip[0]);
                expect(Math.abs(back[1])).toBeGreaterThan(Math.abs(chevron!.back[1]));
            }
        });

        it('regression: one drawn with both ends points out at each', () => {
            const near = arms({ ends: 'both' }).filter(({ tip }) => tip[0] < (start + end) / 2);
            expect(near).toHaveLength(2);
            for (const { back, tip } of near) {
                expect(tip[0]).toBeCloseTo(start + 0.95);
                expect(back[0]).toBeGreaterThan(tip[0]);
            }
        });

        it('regression: a short street keeps its heads on it', () => {
            const a = { x: 0, z: 0 }, b = { x: 0.3, z: 0 }, curve = { a, c: { x: 0.15, z: 0 }, b };
            for (const ends of ['both', 'open'] as const) for (const { back, tip } of arms({ ends }, curve)) for (const [x] of [back, tip]) {
                expect(x).toBeGreaterThanOrEqual(0);
                expect(x).toBeLessThanOrEqual(0.3 + 1e-9);
            }
        });
    });

    it('a strong one has the focus colour and heavier lines; a faint one recedes', () => {
        const strong = drawn(street({ strong: true })), faint = drawn(street({ faint: true }));
        expect(strong('streetEdge')).toEqual([]);
        expect(widest(strong('worldFocus'))).toBeGreaterThan(widest(drawn(street())('streetEdge')));
        for (const name of ['streetBed', 'street', 'streetDash'] as const) for (const { alpha } of faint(name)) expect(alpha).toBeLessThan(1);
    });

    it('is as wide as the smaller object allows, and never a hairline', () => {
        expect(streetScale(PLATFORM_BOX, PLATFORM_BOX)).toBe(1);
        const narrow = streetScale(PLATFORM_BOX, box(0, 0, 1.85, 3.3));
        expect(narrow).toBeLessThan(1);
        expect(streetScale(box(0, 0, 0.01, 0.01), PLATFORM_BOX)).toBeGreaterThan(0.1);
    });
});
