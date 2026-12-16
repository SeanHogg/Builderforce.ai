import { describe, expect, it } from 'vitest';
import { boxEdgeSegments, rectSegments, scaffoldSegments } from './dashed';
import { boxMatrices } from './InstancedBoxes';
import { plotPegs } from './SurveyPlots';
import { streetBoxes } from './Streets';
import { ghostBoxes } from './Ghosts';
import { flagCaption } from './DistrictFlags';
import { farCaption } from './FarDistricts';
import { outlineHeight } from './ChangedOutlines';
import { scaffoldHeight } from './Scaffolding';
import type { SiteBuilding } from './constructionModel';

const building = (x: number, z: number, top: number): SiteBuilding => ({ slot: 1, key: 'st:a', x, z, top, foot: 3.6, files: 1, district: 0 });

describe('construction parts', () => {
    it('draws a rectangle as four segments, a box as twelve and a four-lift scaffold as 4 posts, 5 rings and 8 braces', () => {
        expect(rectSegments(0, 0, 2, 4, 1)).toHaveLength(4 * 6);
        expect(rectSegments(0, 0, 2, 4, 1).slice(0, 6)).toEqual([-1, 1, -2, 1, 1, -2]);
        expect(boxEdgeSegments(0, 0, 1, 1, 0, 2)).toHaveLength(12 * 6);
        expect(scaffoldSegments(0, 0, 1, 0, 2)).toHaveLength((4 + 5 * 4 + 4 * 2) * 6);
    });

    it('composes a box matrix from its centre, size and turn', () => {
        const m = boxMatrices([{ x: 1, y: 2, z: 3, w: 4, h: 5, d: 6 }]);
        expect(Array.from(m)).toEqual([4, 0, 0, 0, 0, 5, 0, 0, 0, 0, 6, 0, 1, 2, 3, 1]);
    });

    it('pegs each plot at its four corners, and runs a street from door to door', () => {
        const pegs = plotPegs([building(0, 0, 2)]);
        expect(pegs.map(([x, , z]) => [x, z])).toEqual([[-2.15, -2.15], [2.15, -2.15], [2.15, 2.15], [-2.15, 2.15]]);
        const [street] = streetBoxes([[building(0, 0, 1), building(3, 4, 1)]]);
        expect(street).toMatchObject({ x: 1.5, z: 2, d: 5, turn: Math.atan2(3, 4) });
    });

    it('sizes ghosts, outlines and scaffolds by the building, with a floor for a flat one', () => {
        expect(ghostBoxes([building(0, 0, 2)])[0]).toMatchObject({ y: 1, h: 2, w: 3.7 });
        expect(ghostBoxes([building(0, 0, 0)])[0]!.h).toBe(0.6);
        expect(outlineHeight({ top: 2 })).toBe(2.3);
        expect(scaffoldHeight({ top: 0.1 })).toBe(0.8);
    });

    it('captions flags and far districts with data only', () => {
        expect(flagCaption({ name: 'api', files: 12 })).toBe('api · 12');
        expect(farCaption({ name: 'docs/', files: 3 })).toBe('docs/ · +3');
    });
});
