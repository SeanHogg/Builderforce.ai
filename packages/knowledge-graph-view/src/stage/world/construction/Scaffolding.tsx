/**
 * Scaffolding round each building being read (the design's `makeScaffold`, M:2681-2689, M:2841): four posts, a ring per
 * lift and cross braces, in the warning tone, as tall as the building (at least 0.8). The layer draws every scaffold as
 * one solid `SegmentLines` set.
 */

import type { SiteBuilding } from './constructionModel';
import { scaffoldSegments } from './dashed';

/** How far the scaffold stands off the footprint (the design's FOOT / 2 + 0.3), and its lifts. */
const STANDOFF = 0.3;
const LIFTS = 4;
const MIN_HEIGHT = 0.8;

export function scaffoldHeight(b: Pick<SiteBuilding, 'top'>): number {
    return Math.max(MIN_HEIGHT, b.top);
}

export function writeScaffold(b: SiteBuilding, out: number[]): void {
    scaffoldSegments(b.x, b.z, b.foot / 2 + STANDOFF, 0, scaffoldHeight(b), LIFTS, out);
}
