/**
 * The kiosks on their arcs in front of the HQ, in the design's units (the layer scales them by `U`): their body and screen
 * sizes, each kiosk's spot turned to face the HQ (M:1110-1113, M:1581-1591), and what its screen shows (by the place
 * registry). Pure, so the arrangement is tested without a canvas.
 */

import type { AgentWorldRow } from '../../../viewSpec/agentWorldTypes';
import type { Slot } from '../board/boardLayout';
import { LANDMARK_SITES } from '../landmarks/landmarkSites';
import { placeEntryOf, type ScreenKind } from '../placeRegistry';
import { placeRows } from '../field/placedSlots';

/** A kiosk: a 3.6 × 2.6 × 0.5 body on a post, a 3.2 × 2.2 screen on both faces (M:1583-1586). */
export const KIOSK = {
    width: 3.6,
    height: 2.6,
    depth: 0.5,
    bodyY: 1.6,
    post: 0.3,
    postHeight: 0.4,
    screenWidth: 3.2,
    screenHeight: 2.2,
    /** The arc they stand on, and how far apart the arcs are when one fills. */
    radius: 13.5,
    ringGap: 5,
    /** Kiosks per arc. */
    perRing: 10,
    /** The arc spans ±`spread` radians round the front of the HQ (+z), clear of the board behind it. */
    spread: (100 * Math.PI) / 180,
    captionY: 3.3,
    /** How far every kiosk spot stands from every landmark's home (mockup units): a kiosk's half-width and a landmark's footprint. */
    landmarkClearance: 5,
} as const;

export interface KioskSlot extends Slot { yaw: number }

/** The landmark homes a kiosk spot keeps clear of. The homes are the design's own (M:1096) and never move for a kiosk. */
const LANDMARK_HOMES = Object.values(LANDMARK_SITES).map((site) => site.home);

/** A spot at least `landmarkClearance` from every landmark home. */
function clearOfLandmarks(slot: Slot): boolean {
    return LANDMARK_HOMES.every(([x, z]) => Math.hypot(slot.x - x, slot.z - z) >= KIOSK.landmarkClearance);
}

/** `n` spots spread evenly over arc `ring` (one alone stands dead ahead), each turned to face the HQ. */
function arcSpots(ring: number, n: number): KioskSlot[] {
    const radius = KIOSK.radius + ring * KIOSK.ringGap;
    return Array.from({ length: n }, (_, k) => {
        const angle = n === 1 ? 0 : -KIOSK.spread + (2 * KIOSK.spread * k) / (n - 1);
        const x = Math.sin(angle) * radius, z = Math.cos(angle) * radius;
        return { x, z, yaw: Math.atan2(-x, -z) };
    });
}

/** `want` of the items, spread across them (all of them, in order, when there are exactly `want`). */
function pickSpread<T>(items: readonly T[], want: number): T[] {
    const take = Math.min(want, items.length);
    return Array.from({ length: take }, (_, j) => items[Math.round(((j + 0.5) * items.length) / take - 0.5)]!);
}

/** Arc `ring` divided into `n` spots: the spots, the mirror pairs (k, n−1−k) whose two spots are both clear, and its free centre. */
interface ArcSplit {
    readonly spots: readonly KioskSlot[];
    readonly pairs: readonly number[];
    /** The dead-ahead spot (odd `n` only) is clear of every landmark. */
    readonly centre: boolean;
}

function arcSplit(ring: number, n: number): ArcSplit {
    const spots = arcSpots(ring, n);
    const clear = spots.map(clearOfLandmarks);
    const pairs = Array.from({ length: Math.floor(n / 2) }, (_, k) => k).filter((k) => clear[k] && clear[n - 1 - k]);
    return { spots, pairs, centre: n % 2 === 1 && clear[(n - 1) / 2] === true };
}

/**
 * The largest mirror-symmetric choice of at most `want` of an arc's spots, with the centre (`odd`) or without: whole clear
 * mirror pairs, spread across the clear pairs, in the arc's left-to-right order. Empty when `odd` and the centre is blocked.
 */
function mirroredSpots(arc: ArcSplit, want: number, odd: boolean): KioskSlot[] {
    if (odd && (!arc.centre || want < 1)) return [];
    const n = arc.spots.length;
    const ks = pickSpread(arc.pairs, Math.floor((want - (odd ? 1 : 0)) / 2));
    const indices = [...ks, ...ks.map((k) => n - 1 - k), ...(odd ? [(n - 1) / 2] : [])].sort((a, b) => a - b);
    return indices.map((i) => arc.spots[i]!);
}

/** How good one arc's choice is, compared left to right: it holds every kiosk wanted, holds any, leaves an even rest (so the next arcs can mirror it), holds more. */
function rank(pick: readonly KioskSlot[], want: number, left: number): number[] {
    return [pick.length === want ? 1 : 0, pick.length > 0 ? 1 : 0, pick.length % 2 === left % 2 ? 1 : 0, pick.length];
}

function better(a: readonly number[], b: readonly number[]): boolean {
    const i = a.findIndex((v, j) => v !== b[j]);
    return i >= 0 && a[i]! > b[i]!;
}

/** One arc's kiosks (at most `want` of the `left` still to place): the best mirror-symmetric choice over every division of the arc, the fewest spots first. */
function arcKiosks(ring: number, want: number, left: number): KioskSlot[] {
    let best: KioskSlot[] = [];
    let bestRank = rank(best, want, left);
    for (let n = 1; n <= KIOSK.perRing; n++) {
        const arc = arcSplit(ring, n);
        for (const odd of [false, true]) {
            const pick = mirroredSpots(arc, want, odd);
            const pickRank = rank(pick, want, left);
            if (better(pickRank, bestRank)) [best, bestRank] = [pick, pickRank];
        }
    }
    return best;
}

/**
 * Each kiosk's spot on the arcs in front of the HQ, turned to face it (the design's `atan2(-x, -z)`). An arc holds up to
 * `perRing`, spread evenly; a spot within `landmarkClearance` of a landmark home is skipped, and an arc a landmark crosses
 * holds a mirror-symmetric set of clear spots (whole left/right pairs, plus the dead-ahead spot for an odd count), the
 * fewest spots that hold the most kiosks; any kiosk it cannot hold carries on to the next arc out (an arc that can hold
 * none mirrored is passed over). Where no landmark is near, the spots are the design's evenly spread arcs unchanged.
 * Deterministic; every count is placed (far enough out, an arc is clear).
 */
export function kioskSlots(count: number): KioskSlot[] {
    const slots: KioskSlot[] = [];
    for (let ring = 0; slots.length < count; ring++) {
        const left = count - slots.length;
        slots.push(...arcKiosks(ring, Math.min(KIOSK.perRing, left), left));
    }
    return slots;
}

/** Each kiosk's stand, in the host's order: where a person put it, squared to the field, else its spot on the arcs. */
export function kioskStands(rows: readonly Pick<AgentWorldRow, 'object' | 'laid'>[]): KioskSlot[] {
    return placeRows(rows, kioskSlots, ({ x, z }) => ({ x, z, yaw: 0 }));
}

/** A kiosk screen's kind: the place registry's (`ScreenKind`), re-exported for the screens that key on it. */
export type { ScreenKind };

/** By the row's place entry (`screen`), never its id; a place with no screen of its own shows its door sign. */
export function screenKind(row: Pick<AgentWorldRow, 'id' | 'landmark'>): ScreenKind {
    return placeEntryOf(row).screen ?? 'door';
}
