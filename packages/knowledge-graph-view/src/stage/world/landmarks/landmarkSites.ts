/**
 * Where each landmark stands and where its plate pins (the design's PLACES table, M:1096, and its hit heights, `SITE_HITS`,
 * M:2714; `placeObjs`, M:1593-1608, M:2478-2487, held as each landmark's `site` in the place registry), plus the anchors a
 * host's place rows resolve to.
 *
 * A place kind (`launch`, `knowledge`, `ops`…) is ONE landmark shared by every row of that kind: the web canvas's Insights
 * and Visitors both open at one kiosk. A creation kind (`model`, `scene`, `world3d`, `game`) stands one plinth per row, the
 * next one stepped further from the plaza. Which kinds are landmarks, and where each stands, is the place registry's
 * (`group: 'landmark'` and its `site`); the kinds another layer draws (`site`, `card`, `hq`, `board`, the kiosks) have no
 * site and resolve to no anchor.
 *
 * The anchors are the seam for in-world plates and signs: `position` is the landmark's ground centre and `label` the
 * point a plate pins to, both in world units.
 */

import type { AgentWorldLandmark, AgentWorldRow } from '../../../viewSpec/agentWorldTypes';
import { U } from '../../../compute/tasks/placement/levelGeometry';
import { PLACE_REGISTRY, isKindIn, rowsIn, type KindsIn, type LandmarkSite } from '../placeRegistry';
import { hqAt } from '../build/hqAt';
import { placeRows } from '../field/placedSlots';

export type { LandmarkSite };

/** x, y, z. A plain tuple, so it passes straight to a three.js `position` / `rotation` prop. */
export type Triple = [number, number, number];

/** The kinds `WorldLandmarks` stands up: the registry's `landmark` group. */
export type LandmarkKind = KindsIn<'landmark'>;

/** A landmark kind's site: its registry entry's (every landmark entry has one, or this fails to compile). */
function siteOf(kind: LandmarkKind): LandmarkSite {
    return PLACE_REGISTRY[kind].site;
}

/** The landmark kinds in drawing order: the registry's landmark entries, in its order. */
export const LANDMARK_KINDS: readonly LandmarkKind[] = (Object.keys(PLACE_REGISTRY) as AgentWorldLandmark[])
    .filter((kind): kind is LandmarkKind => isKindIn('landmark', kind));

/** Every landmark kind's site, in drawing order: derived from the place registry, never a second table. */
export const LANDMARK_SITES: Readonly<Record<LandmarkKind, LandmarkSite>> = Object.fromEntries(
    LANDMARK_KINDS.map((kind) => [kind, siteOf(kind)]),
) as Record<LandmarkKind, LandmarkSite>;

/** The step between two creations of one kind (mockup units): a plinth's hit box (2.6) and a gap. */
export const PER_ROW_STEP = 3.4;

/** Where a landmark stands and where its plate pins, for the rows it stands for. */
export interface LandmarkAnchor {
    /** `landmark:<kind>` for a place, `landmark:<kind>:<row id>` for a creation. Also the React key and the group's name. */
    readonly id: string;
    /** The registry group that draws it (always a landmark), so it is a `PlaceAnchor` too (`../placeAnchors`). */
    readonly group: 'landmark';
    readonly kind: LandmarkKind;
    /** The host rows this landmark opens (one for a creation; every row of the kind for a place). */
    readonly rows: readonly AgentWorldRow[];
    /** The ground centre, world units. */
    readonly position: Triple;
    /** Where a plate or sign pins, world units. */
    readonly label: Triple;
    /** A `facesPlaza` site only: the turn (radians about y) that faces the landmark's +z toward the plaza's centre. */
    readonly yaw?: number;
    /** A `facesPlaza` site only: its distance to the plaza's centre in MOCKUP units (the builder's own drawing units). */
    readonly reach?: number;
}

/** A landmark kind: the registry's `landmark` group (`isKindIn`), narrowed to the kinds this file has sites for. */
export function isLandmarkKind(kind: string | undefined): kind is LandmarkKind {
    return isKindIn('landmark', kind);
}

/** The anchors of every landmark the rows name, in {@link LANDMARK_KINDS} order then row order. `unit` scales mockup units. */
export function landmarkAnchors(places: readonly AgentWorldRow[], unit: number = U): LandmarkAnchor[] {
    const byKind = new Map<LandmarkKind, AgentWorldRow[]>();
    for (const row of rowsIn(places, 'landmark')) {
        const kind = row.landmark as LandmarkKind;
        const rows = byKind.get(kind) ?? [];
        rows.push(row);
        byKind.set(kind, rows);
    }
    const anchors: LandmarkAnchor[] = [], hq = hqAt(places);
    for (const kind of LANDMARK_KINDS) {
        const rows = byKind.get(kind);
        if (!rows) continue;
        const { home: [x, z], labelY, perRow, facesPlaza } = LANDMARK_SITES[kind];
        // Further creations step away from the plaza's centre line, so a row of plinths never crosses it.
        const away = x < 0 ? -1 : 1;
        const shares = perRow ? rows.map((row) => [row]) : [rows];
        // A creation a person moved stands on its own spot; a shared place has only the workspace's layout to move it.
        const shared = rows[0]!.laid;
        const movable: readonly Pick<AgentWorldRow, 'object' | 'laid'>[] = perRow ? rows : [shared ? { laid: shared } : {}];
        const stands = placeRows(movable, (count) => Array.from({ length: count }, (_, i) => ({ x: x + away * i * PER_ROW_STEP, z })), (object) => ({ x: object.x, z: object.z }));
        shares.forEach((share, i) => {
            const { x: mx, z: mz } = stands[i]!;
            const gx = mx * unit, gz = mz * unit;
            anchors.push({
                id: perRow ? `landmark:${kind}:${share[0]!.id}` : `landmark:${kind}`,
                group: 'landmark', kind, rows: share, position: [gx, 0, gz], label: [gx, labelY * unit, gz],
                ...(facesPlaza ? { yaw: Math.atan2(mx - hq.x, mz - hq.z), reach: Math.hypot(mx - hq.x, mz - hq.z) } : {}),
            });
        });
    }
    return anchors;
}

/**
 * The city gate's anchor: the gate place's when the host has one, else where the gate stands in the design. The site
 * sign stands on it and a review's crew walks in through it.
 */
export function gateAnchor(
    anchors: readonly (Pick<LandmarkAnchor, 'position' | 'label'> & { readonly kind: string | null })[],
    unit: number = U,
): Pick<LandmarkAnchor, 'position' | 'label'> {
    const gate = anchors.find((anchor) => anchor.kind === 'gate');
    if (gate) return gate;
    const { home: [x, z], labelY } = LANDMARK_SITES.gate;
    return { position: [x * unit, 0, z * unit], label: [x * unit, labelY * unit, z * unit] };
}

/** A plaza-facing landmark's road (mockup units): its length back to the plaza's centre and the turn that faces along it. */
export interface LandmarkRoad {
    readonly length: number;
    readonly facing: number;
}

/** The road of a `facesPlaza` anchor (the city gate), from its `reach` and `yaw`; none for any other landmark. */
export function gateRoad(anchor: Pick<LandmarkAnchor, 'yaw' | 'reach'>): LandmarkRoad | undefined {
    return anchor.reach === undefined ? undefined : { length: anchor.reach, facing: anchor.yaw ?? 0 };
}
