/**
 * Buildings changed since the review (the design's dashed outlines, M:2734, M:2834-2835): a dashed box in the warning
 * tone round the footprint, up to just over the roof, on the finished city only (never while a scan rebuilds it). The
 * changed files come from the Changes port's set; the layer draws every outline as one `SegmentLines` set.
 */

import type { SiteBuilding } from './constructionModel';
import { boxEdgeSegments } from './dashed';

/** The outline's margin round the footprint and its clearance over the roof (the design's FOOT + 0.5, top + 0.3). */
const MARGIN = 0.5;
const CLEARANCE = 0.3;
const MIN_HEIGHT = 0.2;
/** The outline's dash (the design's 0.35). */
export const OUTLINE_DASH = 0.35;

export function outlineHeight(b: Pick<SiteBuilding, 'top'>): number {
    return Math.max(MIN_HEIGHT, b.top + CLEARANCE);
}

export function writeOutline(b: SiteBuilding, out: number[]): void {
    boxEdgeSegments(b.x, b.z, b.foot + MARGIN, b.foot + MARGIN, 0, outlineHeight(b), out);
}
