/**
 * Where each landmark stands and where its plate pins: pure data from the design's PLACES table (M:1096) and its hit
 * heights (`SITE_HITS`, M:2714; `placeObjs`, M:1593-1608, M:2478-2487), plus the anchors a host's place rows resolve to.
 *
 * A place kind (`launch`, `knowledge`, `ops`…) is ONE landmark shared by every row of that kind: the web canvas's Insights
 * and Visitors both open at one kiosk. A creation kind (`model`, `scene`, `world3d`, `game`) stands one plinth per row, the
 * next one stepped further from the plaza. Kinds another package draws (`site`, `card`, `hq`, `board`, the kiosks) are not
 * here and resolve to no anchor.
 *
 * The anchors are the seam for in-world plates and signs: `position` is the landmark's ground centre and `label` the
 * point a plate pins to, both in world units.
 */

import type { AgentWorldLandmark, AgentWorldRow } from '../../../viewSpec/agentWorldTypes';
import { U } from '../../../compute/tasks/placement/levelGeometry';

/** x, y, z. A plain tuple, so it passes straight to a three.js `position` / `rotation` prop. */
export type Triple = [number, number, number];

/** The kinds this package stands up, in drawing order. */
export const LANDMARK_KINDS = [
    'gate', 'office', 'sources', 'depot', 'testlab', 'gateway', 'workshop', 'data', 'knowledge', 'ops', 'launch',
    'model', 'game', 'scene', 'world3d',
] as const satisfies readonly AgentWorldLandmark[];

export type LandmarkKind = (typeof LANDMARK_KINDS)[number];

export interface LandmarkSite {
    /** The design's x, z (mockup units). */
    readonly home: readonly [number, number];
    /** How high above the ground the plate pins (mockup units): just above the landmark's hit box. */
    readonly labelY: number;
    /** One landmark per row (a creation on its plinth) rather than one shared by every row of the kind (a place). */
    readonly perRow: boolean;
}

export const LANDMARK_SITES: Readonly<Record<LandmarkKind, LandmarkSite>> = {
    gate: { home: [4, 21], labelY: 5.2, perRow: false },
    office: { home: [-4, 24.5], labelY: 4.2, perRow: false },
    sources: { home: [-10.5, 23], labelY: 6, perRow: false },
    depot: { home: [14, 27.5], labelY: 5.2, perRow: false },
    testlab: { home: [40, -8], labelY: 5, perRow: false },
    gateway: { home: [-40, -14], labelY: 5.2, perRow: false },
    workshop: { home: [40, 3], labelY: 4.6, perRow: false },
    data: { home: [-38, -2], labelY: 4.2, perRow: false },
    knowledge: { home: [-25, 25], labelY: 4.6, perRow: false },
    ops: { home: [-10, 14.5], labelY: 4, perRow: false },
    launch: { home: [0, -30], labelY: 7.2, perRow: false },
    model: { home: [-11, -15.5], labelY: 3.2, perRow: true },
    game: { home: [11, -15.5], labelY: 2.6, perRow: true },
    scene: { home: [-13, -23], labelY: 3.4, perRow: true },
    world3d: { home: [13, -23], labelY: 3.8, perRow: true },
};

/** The step between two creations of one kind (mockup units): a plinth's hit box (2.6) and a gap. */
export const PER_ROW_STEP = 3.4;

/** Where a landmark stands and where its plate pins, for the rows it stands for. */
export interface LandmarkAnchor {
    /** `landmark:<kind>` for a place, `landmark:<kind>:<row id>` for a creation. Also the React key and the group's name. */
    readonly id: string;
    readonly kind: LandmarkKind;
    /** The host rows this landmark opens (one for a creation; every row of the kind for a place). */
    readonly rows: readonly AgentWorldRow[];
    /** The ground centre, world units. */
    readonly position: Triple;
    /** Where a plate or sign pins, world units. */
    readonly label: Triple;
}

export function isLandmarkKind(kind: string | undefined): kind is LandmarkKind {
    return kind !== undefined && Object.prototype.hasOwnProperty.call(LANDMARK_SITES, kind);
}

/** The anchors of every landmark the rows name, in {@link LANDMARK_KINDS} order then row order. `unit` scales mockup units. */
export function landmarkAnchors(places: readonly AgentWorldRow[], unit: number = U): LandmarkAnchor[] {
    const byKind = new Map<LandmarkKind, AgentWorldRow[]>();
    for (const row of places) {
        if (!isLandmarkKind(row.landmark)) continue;
        const rows = byKind.get(row.landmark) ?? [];
        rows.push(row);
        byKind.set(row.landmark, rows);
    }
    const anchors: LandmarkAnchor[] = [];
    for (const kind of LANDMARK_KINDS) {
        const rows = byKind.get(kind);
        if (!rows) continue;
        const { home: [x, z], labelY, perRow } = LANDMARK_SITES[kind];
        // Further creations step away from the plaza's centre line, so a row of plinths never crosses it.
        const away = x < 0 ? -1 : 1;
        const groups = perRow ? rows.map((row) => [row]) : [rows];
        groups.forEach((group, i) => {
            const gx = (x + away * i * PER_ROW_STEP) * unit, gz = z * unit;
            anchors.push({
                id: perRow ? `landmark:${kind}:${group[0]!.id}` : `landmark:${kind}`,
                kind, rows: group, position: [gx, 0, gz], label: [gx, labelY * unit, gz],
            });
        });
    }
    return anchors;
}

/**
 * The city gate's anchor: the gate place's when the host has one, else where the gate stands in the design. The site
 * sign stands on it and a review's crew walks in through it.
 */
export function gateAnchor(anchors: readonly LandmarkAnchor[], unit: number = U): Pick<LandmarkAnchor, 'position' | 'label'> {
    const gate = anchors.find((anchor) => anchor.kind === 'gate');
    if (gate) return gate;
    const { home: [x, z], labelY } = LANDMARK_SITES.gate;
    return { position: [x * unit, 0, z * unit], label: [x * unit, labelY * unit, z * unit] };
}

/** The anchors an agent is at (its focus is one of the anchor's rows): the sources mast blinks while it is read. */
export function busyAnchorIds(anchors: readonly LandmarkAnchor[], agents: readonly { focus?: string }[] | undefined): ReadonlySet<string> {
    const focused = new Set((agents ?? []).map((agent) => agent.focus).filter((focus): focus is string => !!focus));
    if (!focused.size) return new Set();
    return new Set(anchors.filter((anchor) => anchor.rows.some((row) => focused.has(row.id))).map((anchor) => anchor.id));
}
