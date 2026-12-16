/**
 * Scanning is construction (fidelity inventory §14, the design's `syncSite`, M:2817-2848): what the site's scenery shows
 * for the folded site state, and where. Pure and worker-safe: the layer (`ConstructionLayer`) only draws what this decides.
 *
 * Everything here is in MOCKUP units (the stage's world units ÷ `U`), on the ground the district plates stand on (y = 0),
 * so the scenery reads the design's sizes as written. The inputs are the stage's own: the world placement on show (its
 * `level.children`: the buildings and districts), the MarkSet's keys, the folded `SiteSignState`, the Changes port's set,
 * the crowd's reading agents and the incident index's neighbours. No new state: a scan is `status: 'loading'` with
 * `filesDone` / `filesTotal`.
 */

import { pathOf } from '../../../graphModel';
import { SLOT_FOLDER, SLOT_NODE, type Placement } from '../../types';
import type { SiteSignState, SiteStatus } from '../../../viewSpec/agentWorldTypes';

/** How the code city is drawn in a site state (the design's `SITE_STATES[…].city`, M:2517-2528). */
export type CityMode = 'full' | 'plots' | 'half' | 'none' | 'ghost' | 'blueprint';

const CITY: Record<SiteStatus, CityMode> = {
    ready: 'full', 'view-crashed': 'full', loading: 'plots', idle: 'plots', error: 'plots', 'load-failed': 'plots',
    empty: 'none', 'not-here': 'ghost', stale: 'blueprint', refreshFailed: 'blueprint', 'layout-pending': 'half',
};

export function cityOf(status: SiteStatus): CityMode {
    return CITY[status];
}

/** Which scenery shows. `works`: cranes and scaffolding on the buildings being read, or a crane over every district. */
export interface Scenery {
    city: CityMode;
    scanning: boolean;
    plots: boolean;
    ghosts: 'scan' | 'ghost' | 'blueprint' | null;
    flags: boolean;
    works: 'reading' | 'districts' | null;
    streets: boolean;
    courier: boolean;
    outlines: boolean;
    far: boolean;
}

/** The scenery of a site state; no site (a bare stage) is the finished city. */
export function sceneryFor(site: SiteSignState | null): Scenery {
    const status = site?.status ?? 'ready';
    const city = cityOf(status);
    const scanning = status === 'loading';
    const total = site?.filesTotal ?? 0;
    return {
        city, scanning,
        plots: city === 'plots' || city === 'half',
        ghosts: scanning ? 'scan' : city === 'ghost' ? 'ghost' : city === 'blueprint' ? 'blueprint' : null,
        flags: scanning,
        works: status === 'layout-pending' ? 'districts' : scanning ? 'reading' : null,
        streets: city !== 'none' && city !== 'plots',
        // The map is read: the courier carries it to the server depot (the design's upload step, M:2845).
        courier: scanning && total > 0 && (site?.filesDone ?? 0) >= total,
        outlines: city === 'full' && !scanning,
        far: city !== 'none',
    };
}

/** How far the read has got, 0..1. */
export function scanFraction(site: SiteSignState | null): number {
    const total = site?.filesTotal ?? 0;
    return total > 0 ? Math.min(1, Math.max(0, (site?.filesDone ?? 0) / total)) : 0;
}

export interface SiteBuilding { slot: number; key: string; x: number; z: number; top: number; foot: number; files: number; district: number }
export interface SiteDistrict { slot: number; key: string; name: string; x: number; z: number; files: number }
export interface SiteLayout { buildings: SiteBuilding[]; districts: SiteDistrict[] }

const EMPTY_LAYOUT: SiteLayout = { buildings: [], districts: [] };

/**
 * The world level's buildings (`component` children) and districts (`system` children), in mockup units, buildings in
 * slot order (the read order). `lift` is the stage's extrude multiplier (Flat lowers the roofs); `unit` the world scale.
 */
export function siteLayoutOf(placement: Pick<Placement, 'level' | 'position'> | null, unit: number, lift = 1): SiteLayout {
    const children = placement?.level?.level === 'world' ? placement.level.children : null;
    if (!children?.length) return EMPTY_LAYOUT;
    const at = (slot: number, axis: number) => (placement!.position[slot * 3 + axis] ?? 0) / unit;
    const districts: SiteDistrict[] = children.filter((c) => c.kind === 'system')
        .map((c) => ({ slot: c.slot, key: c.key, name: c.name, x: at(c.slot, 0), z: at(c.slot, 2), files: 0 }));
    const buildings: SiteBuilding[] = children.filter((c) => c.kind === 'component')
        .map((c) => {
            const x = at(c.slot, 0), z = at(c.slot, 2);
            let district = -1, best = Infinity;
            districts.forEach((d, i) => { const gap = Math.hypot(d.x - x, d.z - z); if (gap < best) { best = gap; district = i; } });
            return { slot: c.slot, key: c.key, x, z, top: Math.max(0, at(c.slot, 1) * lift), foot: c.w, files: c.files, district };
        })
        .sort((a, b) => a.slot - b.slot);
    for (const b of buildings) if (b.district >= 0) districts[b.district]!.files += b.files;
    return { buildings, districts };
}

/** Every id a slot answers to (its key, the node's ref and the file's path), for a focus or a changed path. */
export function slotIndexOf(keys: readonly string[]): Map<string, number> {
    const index = new Map<string, number>();
    keys.forEach((key, slot) => {
        index.set(key, slot);
        if (!key.startsWith('node:')) return;
        const ref = key.slice(5);
        if (!index.has(ref)) index.set(ref, slot);
        const path = pathOf(ref);
        if (path && !index.has(path)) index.set(path, slot);
    });
    return index;
}

export interface SlotOwners {
    index: ReadonlyMap<string, number>;
    parentStation: ArrayLike<number> | null;
    worldEntries: Readonly<Record<number, number>> | undefined;
}

/** The buildings holding these ids (paths, refs or keys): a file's station, folded into its building (`worldEntries`). */
export function buildingSlotsOf(ids: Iterable<string>, owners: SlotOwners, buildings: readonly SiteBuilding[]): Set<number> {
    const slots = new Set(buildings.map((b) => b.slot));
    const found = new Set<number>();
    for (const id of ids) {
        const slot = owners.index.get(id);
        if (slot === undefined) continue;
        if (slots.has(slot)) { found.add(slot); continue; }
        const station = owners.parentStation?.[slot] ?? -1;
        if (station < 0) continue;
        const building = owners.worldEntries?.[station] ?? station;
        if (slots.has(building)) found.add(building);
    }
    return found;
}

/** The buildings a scan leaves as ghosts: all of them on a ghost or blueprint site, the unread ones while a scan runs. */
export function ghostBuildings(layout: SiteLayout, scenery: Scenery, fraction: number): SiteBuilding[] {
    if (!scenery.ghosts) return [];
    if (scenery.ghosts !== 'scan') return layout.buildings;
    return layout.buildings.slice(Math.round(fraction * layout.buildings.length));
}

/** The design's four cranes and four scaffolds (M:2741). */
export const MAX_WORKS = 4;

export interface WorkSite { x: number; z: number; building: SiteBuilding | null }

/**
 * Where the cranes stand: over every district while the layout is pending; otherwise beside each building being read —
 * the ones a reading agent is at, then the read's front (the next building in read order) — at most {@link MAX_WORKS}.
 */
export function workSites(layout: SiteLayout, scenery: Scenery, fraction: number, reading: ReadonlySet<number>): WorkSite[] {
    if (scenery.works === 'districts') return layout.districts.slice(0, MAX_WORKS).map((d) => ({ x: d.x, z: d.z, building: null }));
    if (scenery.works !== 'reading' || !layout.buildings.length) return [];
    const picked = layout.buildings.filter((b) => reading.has(b.slot));
    const front = layout.buildings[Math.min(layout.buildings.length - 1, Math.floor(fraction * layout.buildings.length))]!;
    if (!picked.includes(front)) picked.push(front);
    return picked.slice(0, MAX_WORKS).map((b) => ({ x: b.x + b.foot / 2 + 0.9, z: b.z + b.foot / 2 + 0.9, building: b }));
}

/** The design's cap on streets drawn at once (one instanced draw). */
export const MAX_STREETS = 400;

/** Streets: one per pair of buildings that call each other (the design's `ROADS`, M:2542), from the incident index. */
export function streetPairs(layout: SiteLayout, incident: { of(slot: number): ArrayLike<number> } | null | undefined): [SiteBuilding, SiteBuilding][] {
    if (!incident) return [];
    const bySlot = new Map(layout.buildings.map((b) => [b.slot, b]));
    const pairs: [SiteBuilding, SiteBuilding][] = [];
    for (const a of layout.buildings) {
        const near = incident.of(a.slot);
        for (let i = 0; i < near.length && pairs.length < MAX_STREETS; i++) {
            const b = bySlot.get(near[i]!);
            if (b && b.slot > a.slot) pairs.push([a, b]);
        }
    }
    return pairs;
}

export interface FarDistrict { slot: number; name: string; files: number; x: number; z: number }

/** The design's far-district plot (16.4 square, M:2752) and how many it lays out. */
export const FAR_SIZE = 16.4;
export const MAX_FAR = 4;

interface FolderMarks { keys: readonly string[]; slotKind: ArrayLike<number> }

/**
 * Districts not on the map (the design's `FAR_DISTRICTS`, M:1146): top-level folders the MarkSet holds that no district on
 * show covers, with their file count, laid in a column past the city's east edge.
 */
export function farDistrictsOf(marks: FolderMarks | null, layout: SiteLayout, bounds: { maxX: number; minZ: number }): FarDistrict[] {
    if (!marks) return [];
    const shown = layout.districts.map((d) => d.key.replace(/^dir:/, ''));
    const covered = (dir: string) => shown.some((s) => s === dir || s.startsWith(dir + '/') || dir.startsWith(s + '/'));
    const files = new Map<string, number>();
    marks.keys.forEach((key, slot) => {
        if (marks.slotKind[slot] !== SLOT_NODE || !key.startsWith('node:')) return;
        const path = pathOf(key.slice(5));
        const top = path?.includes('/') ? path.slice(0, path.indexOf('/')) : null;
        if (top) files.set(top, (files.get(top) ?? 0) + 1);
    });
    const far: FarDistrict[] = [];
    marks.keys.forEach((key, slot) => {
        if (far.length >= MAX_FAR || marks.slotKind[slot] !== SLOT_FOLDER || !key.startsWith('dir:')) return;
        const dir = key.slice(4).replace(/\/$/, '');
        const n = files.get(dir) ?? 0;
        if (!dir || dir.includes('/') || !n || covered(dir)) return;
        far.push({ slot, name: dir + '/', files: n, x: bounds.maxX + 12, z: bounds.minZ + FAR_SIZE / 2 + far.length * 23 });
    });
    return far;
}

type Pair = readonly [number, number];
type Point = readonly [number, number, number];

/** Each landmark's door from its centre, mockup units (the design's `PLACES`, M:1099-1101): the site office, the depot. */
export const OFFICE_DOOR: Pair = [0, -2.7];
export const DEPOT_DOOR: Pair = [-1.6, -3.9];
/** The depot's dock, from its centre, where the upload queue's crates wait (the design's DEPOT builder, M:2705). */
export const DEPOT_DOCK = { x: -1.4, y: 0.65, z: -3, pitch: 1.4 } as const;

export interface CourierRoute { from: Pair; to: Pair }

/**
 * The courier's run in mockup units: the site office's door to the server depot's door, from the landmarks' anchors
 * (`landmarkAnchors`, world units). No office on the site: the courier waits at the depot's door.
 */
export function courierRoute(depot: Point, office: Point | null, unit: number): CourierRoute {
    const to: Pair = [depot[0] / unit + DEPOT_DOOR[0], depot[2] / unit + DEPOT_DOOR[1]];
    return { from: office ? [office[0] / unit + OFFICE_DOOR[0], office[2] / unit + OFFICE_DOOR[1]] : to, to };
}

/** The upload queue's crates on the depot's dock, mockup units. */
export function crateSpots(count: number, depot: Point, unit: number): [number, number, number][] {
    return Array.from({ length: count }, (_, i) => [depot[0] / unit + DEPOT_DOCK.x + i * DEPOT_DOCK.pitch, DEPOT_DOCK.y, depot[2] / unit + DEPOT_DOCK.z]);
}

/** The jib's resting heading (the design's 2.36 rad) and its swing. */
export const JIB_REST = 2.36;

/** The crane's jib heading at `now` seconds; a still jib under reduced motion. */
export function jibAngle(now: number, index: number, reducedMotion: boolean): number {
    return reducedMotion ? JIB_REST : JIB_REST + Math.sin(now * 0.9 + index * 1.7) * 0.8;
}

/** The courier on its route at `now` seconds; parked at the depot under reduced motion. */
export function courierAt(now: number, reducedMotion: boolean, route: CourierRoute): { x: number; z: number; heading: number } {
    const { from: [ax, az], to: [bx, bz] } = route;
    const u = reducedMotion ? 1 : (now * 0.45) % 1;
    // a·(1−u) + b·u, not a + (b−a)·u: parked (u = 1) lands exactly on the depot door, with no rounding residue.
    return { x: ax * (1 - u) + bx * u, z: az * (1 - u) + bz * u, heading: Math.atan2(-(bz - az), bx - ax) };
}

/** The upload queue as crates on the depot's dock: three while a retry sends, two left over when it failed (M:2847). */
export function crateCount(upload: { running: boolean; failed: boolean } | undefined): number {
    return upload?.failed ? 2 : upload?.running ? 3 : 0;
}
