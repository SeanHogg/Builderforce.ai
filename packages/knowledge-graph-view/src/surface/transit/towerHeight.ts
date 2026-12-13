/**
 * A tower's height from the size channel — THE one reading, shared by the tower geometry and the stage's Map placement
 * (PRD 43 B1a rule 7: tilting the Map extrudes each station into its tower, height = the size channel). Pure, so the
 * worker can import it without React. Also the tower's pure geometry (foot, fill, shell, label box, paint order), kept
 * here after the SVG `TowerMark` was retired.
 */

import type { StationStyle } from '../overlays';
import type { Point } from './geometry';
import type { Box } from './labelPlacement';

const MIN_H = 14;
const STEP_H = 16;
/** The size channel with nothing to say reads the station's complexity level (the design's `level5('cx')`), else draws a middling tower, never a flat one. */
const NEUTRAL_LEVEL = 2;
const levelOf = (cx: number | undefined): number => (cx !== undefined && cx >= 1 && cx <= 5 ? cx : NEUTRAL_LEVEL);
/** `StationStyle.size` is `5 + level * 2` (1..5) when the channel is ready, else the neutral 8. */
const READY_LEVEL = (size: number): number | null => { const l = (size - 5) / 2; return Number.isInteger(l) && l >= 1 && l <= 5 ? l : null; };

/** `14 + level * 16`: 30px for the lowest level, 94px for the highest. `cx`: the station's complexity level, read only when the size channel has no reading. */
export const towerHeight = (size: number, cx?: number): number => MIN_H + (READY_LEVEL(size) ?? levelOf(cx)) * STEP_H;

export const TOWER_WIDTH = 18;
const BASE_DROP = 6;
/** The radii of the shadow and of the lit top ellipse (the tower's widest and highest extent). */
const SHADOW_RX = 12;
const SHADOW_RY = 5;
const TOP_RY = 4;

export interface TowerGeometry {
    /** The foot of the tower (its shadow's centre). */
    base: Point;
    height: number;
    /** The top-left of the body and of the side face. */
    left: number;
    side: number;
    top: number;
    /** The coverage fill: its top edge and its height; 0 when the ring channel has no reading. */
    fillTop: number;
    fillHeight: number;
    /** MEASURED zero coverage (`style.ring.zeroCoverage`): an outline, not a body. No coverage data at all is neither a shell nor a fill. */
    shell: boolean;
}

export function towerGeometry(at: Point, style: StationStyle, cx?: number): TowerGeometry {
    const height = towerHeight(style.size, cx);
    const baseY = at.y + BASE_DROP;
    const fillHeight = style.ring ? Math.round(height * style.ring.frac) : 0;
    return {
        base: { x: at.x, y: baseY }, height, left: at.x - TOWER_WIDTH / 2, side: at.x + 3, top: baseY - height,
        fillTop: baseY - fillHeight, fillHeight, shell: style.ring?.zeroCoverage === true,
    };
}

/** Nearer towers (lower on the page) paint over farther ones: the drawn stations, ordered by y (stable). */
export function byDepth<T extends { id: string }>(items: readonly T[], positions: ReadonlyMap<string, Point>): T[] {
    return [...items].sort((a, b) => (positions.get(a.id)?.y ?? 0) - (positions.get(b.id)?.y ?? 0));
}

/** Where a pin goes: 12px above the tower's top, so it never sits on the body. */
export const towerPinY = (at: Point, style: StationStyle, cx?: number): number => at.y + BASE_DROP - towerHeight(style.size, cx) - 12;

/** The space a tower takes (its shadow's width, from the top ellipse to the shadow's foot): what the label placer keeps other labels off. */
export function towerBox(at: Point, style: StationStyle, cx?: number): Box {
    const g = towerGeometry(at, style, cx);
    const top = g.top - TOP_RY, foot = g.base.y + SHADOW_RY;
    return { x: at.x - SHADOW_RX, y: top, w: SHADOW_RX * 2, h: foot - top };
}
