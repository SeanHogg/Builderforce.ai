/**
 * Where every place object's plate or sign pins, in world units: the landmarks (`landmarkAnchors`), the HQ room, the board's
 * pad and each kiosk, from the ONE layout each of them stands on (`hqLayout`, `boardLayout`, `kioskLayout`). The website lots
 * pin to their own lot layout (`lotAnchors`). `usePlaceAnchors` is the context adapter: the current host's places.
 */

import { useContext, useMemo } from 'react';
import { visibleAgents } from '@builderforce/agent-world/stage';
import type { AgentWorldLandmark, AgentWorldRow } from '../../viewSpec/agentWorldTypes';
import { WorldActivityContext, type WorldActivity } from '../../viewSpec/worldActivity';
import { U } from '../../compute/tasks/placement/levelGeometry';
import { BOARD_CAPTION_Y, BOARD_CAPTION_Z, boardPadFor } from './board/boardLayout';
import { hqCaptionAt, hqDesignOf, type HqRoomSize } from './hq/hqLayout';
import { WorkspaceSiteContext } from './hq/siteContext';
import { KIOSK, kioskSlots } from './kiosk/kioskLayout';
import { landmarkAnchors, type LandmarkAnchor, type Triple } from './landmarks/landmarkSites';
import { rowsIn, type PlaceGroup } from './placeRegistry';

/** One place object's anchor. A landmark's is a `LandmarkAnchor` (its `group` is `'landmark'`). */
export interface PlaceAnchor {
    /** Unique: `landmark:<kind>[:<row id>]`, `hq`, `board`, `kiosk:<row id>`. */
    readonly id: string;
    readonly group: PlaceGroup;
    /** The rows' landmark kind; null for a kiosk whose row names none. */
    readonly kind: AgentWorldLandmark | null;
    /** The host rows this object opens (the first is the one its tag is keyed by). */
    readonly rows: readonly AgentWorldRow[];
    /** The ground centre, world units. */
    readonly position: Triple;
    /** Where a plate or sign pins, world units. */
    readonly label: Triple;
}

const scaled = ([x, y, z]: readonly [number, number, number], unit: number): Triple => [x * unit, y * unit, z * unit];

/**
 * The plaza's place field (mockup units): where the design stands its place objects round the HQ — the PLACES table's homes
 * (M:1084-1104), the kiosk arcs, the board pad, the connector docks behind the creations and up to twelve plinths a creation
 * kind — with a landmark's footprint (6) of margin. The ground (`GROUND_SIZE`) runs far past it; nothing stands out there.
 */
export const PLACE_FIELD = { minX: -56, maxX: 56, minZ: -54, maxZ: 34 } as const;

/** The anchor's object and its plate both stand inside the {@link PLACE_FIELD} (`unit` scales mockup units). */
export function inPlaceField(anchor: Pick<PlaceAnchor, 'position' | 'label'>, unit: number = U): boolean {
    const inside = ([x, , z]: Triple) => x >= PLACE_FIELD.minX * unit && x <= PLACE_FIELD.maxX * unit
        && z >= PLACE_FIELD.minZ * unit && z <= PLACE_FIELD.maxZ * unit;
    return inside(anchor.position) && inside(anchor.label);
}

export function isLandmarkAnchor(anchor: PlaceAnchor): anchor is LandmarkAnchor {
    return anchor.group === 'landmark';
}

/**
 * Every place object's anchor: the landmarks first (their order), then the HQ room, the board's pad and the kiosks in the
 * host's order. The HQ and the board stand only for their rows; the pad is where `boardPadFor` lays it for the cards.
 */
export function placeAnchors(places: readonly AgentWorldRow[], unit: number = U, room: HqRoomSize = hqDesignOf(undefined)): PlaceAnchor[] {
    const anchors: PlaceAnchor[] = [...landmarkAnchors(places, unit)];
    const hq = rowsIn(places, 'hq');
    if (hq.length) anchors.push({ id: 'hq', group: 'hq', kind: 'hq', rows: hq, position: [0, 0, 0], label: scaled(hqCaptionAt(room), unit) });
    const kiosks = rowsIn(places, 'kiosk');
    const board = rowsIn(places, 'board');
    // The pad's plate stands only for board rows: cards alone lay a pad, but no plate.
    const pad = boardPadFor(board.length, rowsIn(places, 'card').length);
    if (board.length && pad) {
        anchors.push({ id: 'board', group: 'board', kind: 'board', rows: board,
            position: scaled([pad.x, 0, pad.z], unit), label: scaled([0, BOARD_CAPTION_Y, BOARD_CAPTION_Z], unit) });
    }
    const slots = kioskSlots(kiosks.length);
    kiosks.forEach((row, i) => {
        const { x, z } = slots[i]!;
        anchors.push({ id: `kiosk:${row.id}`, group: 'kiosk', kind: row.landmark ?? null, rows: [row],
            position: scaled([x, 0, z], unit), label: scaled([x, KIOSK.captionY, z], unit) });
    });
    return anchors;
}

/** The anchors an agent is at (its focus is one of the anchor's rows): the sources mast blinks while it is read. */
export function busyAnchorIds(anchors: readonly Pick<PlaceAnchor, 'id' | 'rows'>[], agents: readonly { focus?: string }[] | undefined): ReadonlySet<string> {
    const focused = new Set((agents ?? []).map((agent) => agent.focus).filter((focus): focus is string => !!focus));
    if (!focused.size) return new Set();
    return new Set(anchors.filter((anchor) => anchor.rows.some((row) => focused.has(row.id))).map((anchor) => anchor.id));
}

/**
 * The ONE busy source: the anchors an agent ON THE STAGE is at, i.e. the crowd's own shown agents (`visibleAgents`: an
 * agent of a hidden chat is not drawn, so it is at no place). A landmark's halo and every plate's `data-busy` read this.
 */
export function busyPlaceIds(anchors: readonly Pick<PlaceAnchor, 'id' | 'rows'>[], activity: Pick<WorldActivity, 'agents' | 'hiddenChats'> | null): ReadonlySet<string> {
    return busyAnchorIds(anchors, activity ? visibleAgents(activity.agents, activity.hiddenChats) : undefined);
}

/** The context adapter of {@link busyPlaceIds}: the current crowd (`WorldActivityContext`). */
export function useBusyPlaceIds(anchors: readonly PlaceAnchor[]): ReadonlySet<string> {
    const activity = useContext(WorldActivityContext);
    const agents = activity?.agents, hiddenChats = activity?.hiddenChats;
    return useMemo(() => busyPlaceIds(anchors, agents && hiddenChats ? { agents, hiddenChats } : null), [anchors, agents, hiddenChats]);
}

/** The anchors of the current host's places (empty outside a workspace site). */
export function usePlaceAnchors(): readonly PlaceAnchor[] {
    const site = useContext(WorkspaceSiteContext);
    const places = site?.places;
    const design = site?.room?.design;
    return useMemo(() => (places ? placeAnchors(places, U, design) : []), [places, design]);
}
