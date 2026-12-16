/**
 * Where the HQ's neighbours stand, in the design's units (the layer scales them by `U`): the board's cards lying flat behind the
 * HQ (M:1086-1092, M:1567-1574) and the kiosks on an arc in front of it (M:1110-1113, M:1581-1591). Pure, so the arrangement
 * is tested without a canvas. The website lots have their own layout (`../lots/lotLayout.ts`).
 */

import type { AgentWorldRow } from '../../../viewSpec/agentWorldTypes';
import { isLandmarkKind } from '../landmarks/landmarkSites';
import { handleTag, kindOfPlace, type HandleTag } from '../../interaction/affordances';
import { placeActions, type WorkspaceSiteValue } from './siteContext';

/** What a place is drawn as in the HQ quarter. */
export type HqPlaceKind = 'lot' | 'card' | 'kiosk';

/** The landmarks this quarter draws. The place landmarks and the 3D creations on plinths are `WorldLandmarks`' (`isLandmarkKind`). */
const HQ_LANDMARKS: Readonly<Record<string, HqPlaceKind>> = { site: 'lot', card: 'card', app: 'kiosk', insights: 'kiosk', terminal: 'kiosk' };

/**
 * A row's kind here, or null when another layer draws it (`WorldLandmarks`, so no row is drawn twice) or nothing does (a
 * connector dock is a panel, never a world object; `hq` and `board` rows name the room and pad this layer always draws).
 * A row with no landmark is a card when it is a canvas object, a door kiosk otherwise.
 */
export function hqPlaceKind(row: AgentWorldRow): HqPlaceKind | null {
    if (row.id.startsWith('dock:') || isLandmarkKind(row.landmark)) return null;
    const landmark: string | undefined = row.landmark;
    if (landmark) return Object.hasOwn(HQ_LANDMARKS, landmark) ? HQ_LANDMARKS[landmark]! : null;
    return row.id.startsWith('object:') ? 'card' : 'kiosk';
}

/** What a place's tag may add: a name other than the row's, a stage halo, and its own Run / Publish (`placeActions`). */
export type PlaceHandleExtra = Partial<Pick<HandleTag, 'name' | 'highlight' | 'actions' | 'alsoOpens'>>;

/**
 * The interaction layer's tag for a place drawn in the world (its badge, hover and action bar find it on the group's
 * `userData`): the HQ quarter's lots, cards and kiosks, and the landmarks.
 */
export function placeHandle(row: AgentWorldRow, running?: boolean, extra: PlaceHandleExtra = {}): ReturnType<typeof handleTag> {
    return handleTag({
        key: row.id, kind: kindOfPlace(row) ?? 'door', name: extra.name ?? row.title,
        ...(running === undefined ? {} : { running }),
        ...(extra.highlight ? { highlight: true } : {}),
        ...(extra.actions ? { actions: extra.actions } : {}),
        ...(extra.alsoOpens?.length ? { alsoOpens: extra.alsoOpens } : {}),
    });
}

/**
 * The tag of ONE world object that stands for several places (the HQ for Chat and Room design, the board pad for Board and
 * Ideas, the launch pad for Launch and the tour): named for all of them, keyed by the first, which its Run / Publish act on,
 * with one further Open chip for each of the others. Running while any of them runs.
 */
export function sharedPlaceHandle(
    rows: readonly AgentWorldRow[],
    site: Pick<WorkspaceSiteValue, 'run' | 'placeAction'> | null | undefined,
    extra: PlaceHandleExtra = {},
): ReturnType<typeof handleTag> {
    const first = rows[0]!;
    const running = rows.some((row) => site?.run?.[row.id] === 'running');
    const actions = placeActions(site, first.id);
    return placeHandle(first, running || undefined, {
        name: rows.map((row) => row.title).join(' · '),
        alsoOpens: rows.slice(1).map((row) => ({ id: row.id, name: row.title })),
        ...(actions ? { actions } : {}),
        ...extra,
    });
}

/** The shell's HQ row (landmark `hq`), whose id the HQ room's tag carries; none ⇒ the room is scenery. */
export function hqRow(places: readonly AgentWorldRow[]): AgentWorldRow | undefined {
    return places.find((row) => row.landmark === 'hq');
}

/** Every row the HQ room stands for (landmark `hq`: Chat, Room design), in the host's order. */
export function hqRows(places: readonly AgentWorldRow[]): AgentWorldRow[] {
    return places.filter((row) => row.landmark === 'hq');
}

/** Every row the board's pad stands for (landmark `board`: Board, Ideas), in the host's order. */
export function boardRows(places: readonly AgentWorldRow[]): AgentWorldRow[] {
    return places.filter((row) => row.landmark === 'board');
}

export interface HqPlaces {
    cards: AgentWorldRow[];
    lots: AgentWorldRow[];
    kiosks: AgentWorldRow[];
}

/** The places split by what they are drawn as, each list in the host's order. */
export function classifyPlaces(places: readonly AgentWorldRow[]): HqPlaces {
    const out: HqPlaces = { cards: [], lots: [], kiosks: [] };
    for (const row of places) {
        const kind = hqPlaceKind(row);
        if (kind) out[`${kind}s`].push(row);
    }
    return out;
}

/** The board: cards 3.6 × 2.4 lying flat, three to a row, 4.2 apart, rows 3.4 apart from z = −13.6 (M:1086-1092, M:1567). */
export const BOARD = {
    cardWidth: 3.6,
    cardDepth: 2.4,
    columns: 3,
    pitchX: 4.2,
    pitchZ: 3.4,
    firstZ: -13.6,
    width: 14.4,
    /** The pad's margin round the card rows, front to back. */
    margin: 0.8,
    /** A card lies this high, just above the pad (0.06). */
    cardY: 0.08,
} as const;

export interface Slot { x: number; z: number }

/** Each card's centre: rows of `BOARD.columns`, every row centred (a short last row too, as in the design's second row). */
export function cardSlots(count: number): Slot[] {
    const slots: Slot[] = [];
    for (let i = 0; i < count; i++) {
        const row = Math.floor(i / BOARD.columns);
        const inRow = Math.min(BOARD.columns, count - row * BOARD.columns);
        const k = i % BOARD.columns;
        slots.push({ x: (k - (inRow - 1) / 2) * BOARD.pitchX, z: BOARD.firstZ - row * BOARD.pitchZ });
    }
    return slots;
}

/** The pad under the cards: the design's 14.4 × 7.6 for two rows, one row deeper per extra row; null with no card. */
export function boardPad(count: number): { x: number; z: number; width: number; depth: number } | null {
    if (count <= 0) return null;
    const rows = Math.ceil(count / BOARD.columns);
    const depth = rows * BOARD.pitchZ + BOARD.margin;
    return { x: 0, z: BOARD.firstZ - ((rows - 1) * BOARD.pitchZ) / 2, width: BOARD.width, depth };
}

/** Where the board's caption sits: in front of the first row (M:1568). */
export const BOARD_CAPTION_Z = -11.2;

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
} as const;

export interface KioskSlot extends Slot { yaw: number }

/** Each kiosk's spot on the arcs in front of the HQ, turned to face it (the design's `atan2(-x, -z)`). */
export function kioskSlots(count: number): KioskSlot[] {
    const slots: KioskSlot[] = [];
    for (let i = 0; i < count; i++) {
        const ring = Math.floor(i / KIOSK.perRing);
        const inRing = Math.min(KIOSK.perRing, count - ring * KIOSK.perRing);
        const k = i % KIOSK.perRing;
        const angle = inRing === 1 ? 0 : -KIOSK.spread + (2 * KIOSK.spread * k) / (inRing - 1);
        const radius = KIOSK.radius + ring * KIOSK.ringGap;
        const x = Math.sin(angle) * radius, z = Math.cos(angle) * radius;
        slots.push({ x, z, yaw: Math.atan2(-x, -z) });
    }
    return slots;
}

/** What a kiosk's screen shows (M:1626-1654): the app, the insights chart, the terminal, or the place's own sign. */
export type ScreenKind = 'app' | 'insights' | 'terminal' | 'door';

/** By the row's kiosk landmark (`app` | `insights` | `terminal`); any other row is a door sign. */
export function screenKind(row: Pick<AgentWorldRow, 'landmark'>): ScreenKind {
    const landmark = row.landmark;
    return landmark === 'app' || landmark === 'insights' || landmark === 'terminal' ? landmark : 'door';
}

