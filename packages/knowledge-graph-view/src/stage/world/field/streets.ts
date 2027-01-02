/**
 * The connections drawn as the design's streets: a bed, the road on it with a line along each edge, and down its middle a broken line
 * that ends in an arrow. A road is as wide as the smaller of the objects it joins allows. All of them are painted bed first, then road,
 * then lines, so two that cross meet in one crossing. Design units; flat (`Ribbons`). Pure.
 */

import type { WorldColors } from '../../../scene/themeTokens';
import type { GroundRect, WorldObjectEdge } from '../../../viewSpec/worldEditing';
import { drawEdge, drawShaft, type EdgeCurve } from './edgePaths';
import { objectScale } from './objects/objectFootprint';
import { toneOf, type Ribbons } from './ribbons';

/** Half widths of a street beside an object of the design's size. */
const BED = 0.725, ROAD = 0.62, KERB = 0.58, KERB_LINE = 0.02, MIDDLE_LINE = 0.03;
/** The size the design draws an object at on a board. */
const DESIGN_SCALE = 0.72;
/** A street is never narrower than this share of the design's. */
const LEAST = 0.35;
/** A connection on the critical path has lines this much heavier. */
const STRONG = 2.5;
/** A connection that is not being read recedes. */
const FAINT = 0.3;

export interface Street { curve: EdgeCurve; scale: number; edge: WorldObjectEdge }

/** How large the street between two objects is; 1 is the design's. */
export const streetScale = (from: GroundRect, to: GroundRect): number =>
    Math.max(LEAST, Math.min(1, Math.min(objectScale(from), objectScale(to)) / DESIGN_SCALE));

/** The path moved this far to its side. */
function beside({ a, c, b }: EdgeCurve, by: number): EdgeCurve {
    const along = (from: typeof a, to: typeof a) => { const dx = to.x - from.x, dz = to.z - from.z, length = Math.hypot(dx, dz) || 1; return { x: (-dz / length) * by, z: (dx / length) * by }; };
    const start = along(a, c), middle = along(a, b), end = along(c, b);
    return { a: { x: a.x + start.x, z: a.z + start.z }, c: { x: c.x + middle.x, z: c.z + middle.z }, b: { x: b.x + end.x, z: b.z + end.z } };
}

export type StreetColors = Pick<WorldColors, 'streetBed' | 'street' | 'streetEdge' | 'streetDash' | 'streetArrow' | 'worldFocus'>;

export function drawStreets(ribbons: Ribbons, streets: readonly Street[], y: number, colors: StreetColors): void {
    const seen = ({ edge }: Street) => (edge.faint && !edge.strong ? FAINT : 1);
    for (const street of streets) drawShaft(ribbons, street.curve, BED * street.scale, y, toneOf(colors.streetBed, seen(street)), undefined);
    for (const street of streets) drawShaft(ribbons, street.curve, ROAD * street.scale, y, toneOf(colors.street, seen(street)), undefined);
    for (const street of streets) {
        const { curve, scale, edge } = street, alpha = seen(street), heavy = edge.strong ? STRONG : 1;
        const kerb = toneOf(edge.strong ? colors.worldFocus : colors.streetEdge, alpha);
        // The middle is always broken, so a connection its person drew broken says so along its edges too.
        for (const side of [-KERB, KERB]) drawShaft(ribbons, beside(curve, side * scale), KERB_LINE * heavy * scale, y, kerb, edge.dash);
        drawEdge(ribbons, curve, MIDDLE_LINE * heavy * scale, y, edge.strong ? kerb : toneOf(colors.streetDash, alpha), { ...edge, dash: edge.dash ?? 'dashed' }, { tone: toneOf(colors.streetArrow, alpha), scale });
    }
}
