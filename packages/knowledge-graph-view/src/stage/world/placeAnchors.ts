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
import { hqAt } from './build/hqAt';
import { hqCaptionAt, hqDesignOf, type HqRoomSize } from './hq/hqLayout';
import { WorkspaceSiteContext } from './hq/siteContext';
import { KIOSK, kioskStands } from './kiosk/kioskLayout';
import { landmarkAnchors, type LandmarkAnchor, type Triple } from './landmarks/landmarkSites';
import { rowsIn, type PlaceGroup } from './placeRegistry';
import { slottedCount } from './field/placedSlots';
import { buildingSignAt, townSignAt, townStands } from './towns/townStands';

/** One place object's anchor. A landmark's is a `LandmarkAnchor` (its `group` is `'landmark'`). */
export interface PlaceAnchor {
    /** Unique: `landmark:<kind>[:<row id>]`, `hq`, `board`, `kiosk:<row id>`, `frame:<row id>`; a town's and a building's row id. */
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
    /** Named only from near (`ZOOM_BANDS.building`): from far its town's sign speaks for it. */
    readonly nearOnly?: true;
}

/** The anchor of the kiosk that stands for this row. */
export const kioskAnchorId = (rowId: string): string => `kiosk:${rowId}`;

/** A fenced area's name stands this high over the middle of its far fence, design units. */
const FRAME_CAPTION_Y = 0.9;

const scaled = ([x, y, z]: readonly [number, number, number], unit: number): Triple => [x * unit, y * unit, z * unit];

export function isLandmarkAnchor(anchor: PlaceAnchor): anchor is LandmarkAnchor {
    return anchor.group === 'landmark';
}

/** A town's sign hangs at its south edge, and a building's at the front of its tile: neither covers what it names. */
function townAnchors(places: readonly AgentWorldRow[], unit: number): PlaceAnchor[] {
    return townStands(places).flatMap((town): PlaceAnchor[] => [
        { id: town.row.id, group: 'town', kind: 'town', rows: [town.row], position: scaled([town.x, 0, town.z], unit), label: scaled(townSignAt(town), unit) },
        ...town.buildings.map((building): PlaceAnchor => ({ id: building.row.id, group: 'building', kind: 'townPlace', rows: [building.row], nearOnly: true,
            position: scaled([building.x, 0, building.z], unit), label: scaled(buildingSignAt(building), unit) })),
    ]);
}

/**
 * Every place object's anchor: the landmarks first (their order), then the HQ room, the board's pad and the kiosks in the
 * host's order. The HQ and the board stand only for their rows; the pad is where `boardPadFor` lays it for the cards.
 */
export function placeAnchors(places: readonly AgentWorldRow[], unit: number = U, room: HqRoomSize = hqDesignOf(undefined)): PlaceAnchor[] {
    const anchors: PlaceAnchor[] = [...landmarkAnchors(places, unit)];
    const hq = rowsIn(places, 'hq');
    if (hq.length) {
        const { x, z } = hqAt(places), [cx, cy, cz] = hqCaptionAt(room);
        anchors.push({ id: 'hq', group: 'hq', kind: 'hq', rows: hq, position: scaled([x, 0, z], unit), label: scaled([x + cx, cy, z + cz], unit) });
    }
    const kiosks = rowsIn(places, 'kiosk');
    const board = rowsIn(places, 'board');
    // The pad's plate stands only for board rows: cards alone lay a pad, but no plate.
    const pad = boardPadFor(board.length, slottedCount(rowsIn(places, 'card')));
    if (board.length && pad) {
        anchors.push({ id: 'board', group: 'board', kind: 'board', rows: board,
            position: scaled([pad.x, 0, pad.z], unit), label: scaled([0, BOARD_CAPTION_Y, BOARD_CAPTION_Z], unit) });
    }
    const slots = kioskStands(kiosks);
    kiosks.forEach((row, i) => {
        const { x, z } = slots[i]!;
        anchors.push({ id: kioskAnchorId(row.id), group: 'kiosk', kind: row.landmark ?? null, rows: [row],
            position: scaled([x, 0, z], unit), label: scaled([x, KIOSK.captionY, z], unit) });
    });
    for (const row of rowsIn(places, 'frame')) {
        if (!row.object) continue;
        const { x, z, depth } = row.object;
        anchors.push({ id: `frame:${row.id}`, group: 'frame', kind: 'frame', rows: [row],
            position: scaled([x, 0, z], unit), label: scaled([x, FRAME_CAPTION_Y, z - depth / 2], unit) });
    }
    anchors.push(...townAnchors(places, unit));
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
