/** The ground that is drawn: whole, facing up, and in bands that lie where the coast says. */
import { describe, expect, it } from 'vitest';
import { WORLD_TOKENS, type WorldTone } from '../../../scene/themeTokens';
import { shoreDistance } from './coastline';
import { groundGeometry, shorelineSegments } from './groundMesh';
import { bandLines, GROUND_TONES, meadowLine, RAY_COUNT } from './shoreBands';
import { WET_SAND } from './worldTerrain';

const TONES = Object.fromEntries(Object.keys(WORLD_TOKENS).map((tone) => [tone, '#808080'])) as Record<WorldTone, string>;

describe('the ground of the island', () => {
    it('regression: has every tone of the design from deep water to woodland, no edge crossing the next', () => {
        const lines = bandLines();
        expect(lines).toHaveLength(GROUND_TONES.length + 1);
        // The horizon and the rectangle inside are no edges of the coast.
        for (let ray = 0; ray < RAY_COUNT; ray += 1) {
            let last = -Infinity;
            for (const line of lines.slice(1, -1)) {
                const inland = shoreDistance(line[ray * 2]!, line[ray * 2 + 1]!);
                expect(inland).toBeGreaterThanOrEqual(last - 1e-3);
                last = inland;
            }
        }
    });

    it('regression: the foam ends on the shore itself, and the south beach reaches to the meadow\'s own curve', () => {
        const lines = bandLines(), line = (tone: (typeof GROUND_TONES)[number]) => lines[GROUND_TONES.indexOf(tone)]!;
        const foamEnd = line('sandWet'), meadow = line('meadow');
        for (let ray = 0; ray < RAY_COUNT; ray += 1) expect(Math.abs(shoreDistance(foamEnd[ray * 2]!, foamEnd[ray * 2 + 1]!))).toBeLessThan(0.01);
        // In front of the HQ: where a person looks.
        const south = Array.from({ length: RAY_COUNT }, (_, ray) => [meadow[ray * 2]!, meadow[ray * 2 + 1]!] as const).filter(([x, z]) => z > 30 && Math.abs(x) < 20);
        expect(south.length).toBeGreaterThan(30);
        for (const [x, z] of south) expect(z).toBeCloseTo(meadowLine(x), 1);
    });

    it('regression: every triangle faces up, none is left to the sky, and a theme only changes the colours', () => {
        const geometry = groundGeometry(TONES), at = geometry.getAttribute('position'), index = geometry.index!;
        let area = 0;
        for (let i = 0; i < index.count; i += 3) {
            const [a, b, c] = [index.getX(i), index.getX(i + 1), index.getX(i + 2)] as const;
            const up = (at.getZ(b) - at.getZ(a)) * (at.getX(c) - at.getX(a)) - (at.getX(b) - at.getX(a)) * (at.getZ(c) - at.getZ(a));
            expect(up).toBeGreaterThanOrEqual(-1e-2);
            area += up / 2;
        }
        // All the triangles together are exactly the ground inside the horizon.
        const horizon = bandLines()[0]!;
        let whole = 0;
        for (let ray = 0; ray < RAY_COUNT; ray += 1) {
            const next = (ray + 1) % RAY_COUNT;
            whole += (horizon[ray * 2]! * horizon[next * 2 + 1]! - horizon[next * 2]! * horizon[ray * 2 + 1]!) / 2;
        }
        expect(area / whole).toBeCloseTo(1, 3);
        expect(groundGeometry({ ...TONES, sea: '#123456' }).getAttribute('position').array).toBe(at.array);
    });

    it('draws the dashed shore where dry land ends', () => {
        const points = shorelineSegments(WET_SAND, 0.06);
        expect(points).toHaveLength(RAY_COUNT * 6);
        for (let i = 0; i < points.length; i += 3) expect(shoreDistance(points[i]!, points[i + 2]!)).toBeCloseTo(WET_SAND, 2);
    });
});
