/**
 * The ONE place registry: what every place kind (`AgentWorldRow.landmark`) is in the world. One entry per kind says which
 * layer draws it (`group`), how the interaction grammar treats it (`interact`, its `AFFORD` row), what a kiosk's screen
 * shows (`screen`), whether its object is haloed while an agent works there (`highlightWhenBusy`) and, for a landmark, where
 * it stands (`site`). Every classification of a place row is a lookup here (`placeEntryOf`); no layer branches on a place
 * kind. A new kind is ONE entry here (and, for a landmark, its builder in `landmarks/placeBuilders`): a kind without an
 * entry, or a landmark without a site, fails to compile.
 *
 * A row with no landmark is still an object in the world: a canvas object lies flat as a card, any other row is a door kiosk
 * (`UNMARKED_OBJECT`, `UNMARKED_DOOR`).
 */

import type { AgentWorldLandmark, AgentWorldRow } from '../../viewSpec/agentWorldTypes';
import type { InteractKind } from '../interaction/affordances';

/** The layer that draws a place: a landmark (`WorldLandmarks`), the HQ room, the board's pad, a card on it, a kiosk, a website lot, a fenced area or ink on the field, a town or a building in one. */
export type PlaceGroup = 'landmark' | 'hq' | 'board' | 'card' | 'kiosk' | 'lot' | 'frame' | 'ink' | 'town' | 'building';

/** What a kiosk's screen shows (M:1626-1654): the app, the insights chart, the terminal, or the place's own sign. */
export type ScreenKind = 'app' | 'insights' | 'terminal' | 'door';

/** Where a landmark stands and how its plate pins (the design's PLACES table, M:1096; hit heights, M:2714). */
export interface LandmarkSite {
    /** The design's x, z (mockup units). */
    readonly home: readonly [number, number];
    /** How high above the ground the plate pins (mockup units): just above the landmark's hit box. */
    readonly labelY: number;
    /** One landmark per row (a creation on its plinth) rather than one shared by every row of the kind (a place). */
    readonly perRow: boolean;
    /** The landmark turns to face the plaza's centre: its anchor carries `yaw` and `reach` (the city gate and its road). */
    readonly facesPlaza?: true;
}

export interface PlaceEntry {
    readonly group: PlaceGroup;
    /** Its interaction kind: the badge icon, primary verb and action bar (`AFFORD`). */
    readonly interact: InteractKind;
    /** A kiosk's screen; absent ⇒ the place's own sign (`'door'`). */
    readonly screen?: ScreenKind;
    /** Its object pulses a stage halo while an agent's focus is one of its rows (the sources mast while it is read). */
    readonly highlightWhenBusy?: true;
    /** A landmark's site (every `landmark` entry has one; `landmarks/landmarkSites` derives `LANDMARK_SITES` from it). */
    readonly site?: LandmarkSite;
}

/** A landmark entry: its interaction kind and its site. */
const landmark = <I extends InteractKind>(interact: I, site: LandmarkSite) => ({ group: 'landmark', interact, site }) as const;
/** A shared place landmark at `home`, its plate `labelY` up. */
const place = (x: number, z: number, labelY: number) => landmark('door', { home: [x, z], labelY, perRow: false });
/** A creation kind: one plinth per row, the first at `home`. */
const plinths = (x: number, z: number, labelY: number): LandmarkSite => ({ home: [x, z], labelY, perRow: true });

/** Every place kind's entry. The landmark entries are in the landmark layer's drawing order (`LANDMARK_KINDS`). */
export const PLACE_REGISTRY = {
    // The HQ quarter: the website lots, the board's cards, the kiosks, the HQ room and the board's pad.
    site: { group: 'lot', interact: 'site' },
    card: { group: 'card', interact: 'card' },
    hq: { group: 'hq', interact: 'door' },
    board: { group: 'board', interact: 'door' },
    app: { group: 'kiosk', interact: 'app', screen: 'app' },
    insights: { group: 'kiosk', interact: 'door', screen: 'insights' },
    terminal: { group: 'kiosk', interact: 'door', screen: 'terminal' },
    // The field: a fenced area that holds objects, and ink drawn on the ground.
    frame: { group: 'frame', interact: 'frame' },
    ink: { group: 'ink', interact: 'card' },
    // The towns: the ground each stands on with its sign, and its buildings (`towns/TownLayer`).
    town: { group: 'town', interact: 'door' },
    townPlace: { group: 'building', interact: 'door' },
    // The place landmarks.
    gate: landmark('door', { home: [4, 21], labelY: 5.2, perRow: false, facesPlaza: true }),
    office: place(-4, 24.5, 4.2),
    sources: { ...place(-10.5, 23, 6), highlightWhenBusy: true },
    depot: place(14, 27.5, 5.2),
    testlab: place(40, -8, 5),
    gateway: place(-40, -14, 5.2),
    workshop: place(40, 3, 4.6),
    data: place(-38, -2, 4.2),
    knowledge: place(-25, 25, 4.6),
    ops: place(-10, 14.5, 4),
    launch: place(0, -30, 7.2),
    // The creations on their plinths, and the game's portal.
    model: landmark('creation', plinths(-11, -15.5, 3.2)),
    game: landmark('game', plinths(11, -15.5, 2.6)),
    scene: landmark('creation', plinths(-13, -23, 3.4)),
    world3d: landmark('creation', plinths(13, -23, 3.8)),
    // The connector docks, each its own place: behind the kiosk arcs' span (±100° round the HQ's front, every arc however
    // many kiosks there are; the kiosk layout keeps every spot `KIOSK.landmarkClearance` from every home), and out behind
    // the creations' plinth rows (z −15.5 and −23, stepping out to |x| ≈ 50 for twelve plinths a kind), clear of the board
    // pad, the launch pad, the website lots (x ≥ 21.8, z ≤ −25) and each other.
    files: place(-14, -36, 5),
    outline: place(-40, -36, 5),
    environments: place(14, -36, 5),
    miro: place(-30, -46, 5),
    social: place(14, -48, 5),
    ads: place(-26, -32, 5),
} as const satisfies Readonly<Record<AgentWorldLandmark, PlaceEntry>>;

/** The place kinds one group draws (e.g. `KindsIn<'landmark'>`), derived from the registry. */
export type KindsIn<G extends PlaceGroup> = {
    [K in AgentWorldLandmark]: (typeof PLACE_REGISTRY)[K]['group'] extends G ? K : never;
}[AgentWorldLandmark];

/** A row with no landmark that is a canvas object: it lies flat on the board as a card, opened as a kiosk is. */
export const UNMARKED_OBJECT: PlaceEntry = { group: 'card', interact: 'kiosk' };
/** Any other row with no landmark (or one this registry does not know): a door kiosk showing the place's sign. */
export const UNMARKED_DOOR: PlaceEntry = { group: 'kiosk', interact: 'door', screen: 'door' };

/** A canvas object's place id. */
const OBJECT_PLACE = 'object:';

/** A kind's registry entry (an own key only, so `toString` is none); undefined for a kind the registry does not know. */
function entryOfKind(kind: string | undefined): PlaceEntry | undefined {
    return kind !== undefined && Object.hasOwn(PLACE_REGISTRY, kind) ? PLACE_REGISTRY[kind as AgentWorldLandmark] : undefined;
}

/** The ONE lookup: a row's registry entry by its landmark, else the unmarked entry its id calls for. */
export function placeEntryOf(row: Pick<AgentWorldRow, 'id' | 'landmark'>): PlaceEntry {
    return entryOfKind(row.landmark) ?? (row.id.startsWith(OBJECT_PLACE) ? UNMARKED_OBJECT : UNMARKED_DOOR);
}

/** A place kind one group draws (e.g. `isKindIn('landmark', kind)`); false for a kind the registry does not know. */
export function isKindIn<G extends PlaceGroup>(group: G, kind: string | undefined): kind is KindsIn<G> {
    return entryOfKind(kind)?.group === group;
}

/** The interaction kind of a shell place row: every place is an object in the world. */
export function kindOfPlace(row: Pick<AgentWorldRow, 'id' | 'landmark'>): InteractKind {
    return placeEntryOf(row).interact;
}

/** Every row one group draws, in the host's order. */
export function rowsIn<T extends Pick<AgentWorldRow, 'id' | 'landmark'>>(places: readonly T[], group: PlaceGroup): T[] {
    return places.filter((row) => placeEntryOf(row).group === group);
}

export interface HqPlaces {
    cards: AgentWorldRow[];
    lots: AgentWorldRow[];
    kiosks: AgentWorldRow[];
}

/** The HQ's neighbours split by what they are drawn as (`rowsIn` per group), each list in the host's order. */
export function classifyPlaces(places: readonly AgentWorldRow[]): HqPlaces {
    return { cards: rowsIn(places, 'card'), lots: rowsIn(places, 'lot'), kiosks: rowsIn(places, 'kiosk') };
}
