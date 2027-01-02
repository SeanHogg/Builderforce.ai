/**
 * A part of a landmark that is no solid of its merged mesh (it moves, glows or is seen through), as data: one shape at all its
 * places. The World draws it (`FigureParts`) and an exported World holds it (`../worldFile`), from the same list.
 */

import type { Shape } from '../worldShapes';
import type { Triple } from './landmarkSites';
import type { LandmarkTones } from './landmarkTones';

export interface FigurePart {
    readonly shape: Shape;
    readonly tone: keyof LandmarkTones;
    readonly at: readonly Triple[];
    /** One turn about the vertical per place, radians. */
    readonly yaw?: readonly number[];
    /** Its own turn, radians about x, y and z. */
    readonly rotation?: Triple;
    /** How strongly it gives its colour off. */
    readonly glow?: number;
    /** It is a light, and casts no shadow. */
    readonly shadowless?: boolean;
    /** Less than 1: it is seen through, and casts no shadow. */
    readonly opacity?: number;
    readonly metalness?: number;
    readonly roughness?: number;
    /** It has no thickness: it is seen from behind too. */
    readonly twoSided?: boolean;
}
