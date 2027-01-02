/**
 * WHAT STANDS AROUND THE OFFICE, as massing blocks for an exported twin: a box per board object, kiosk and landmark and a tower per
 * website folder, each where the World stands it (`placeAnchors`, `placedSlots`, `lotLayout`) and named for what it is. Built from the
 * host's rows, never from the live scene. Pure; loaded with the export.
 */

import type { TwinModel, TwinNode } from '@builderforce/stage3d/models';
import type { AgentWorldRow } from '../../viewSpec/agentWorldTypes';
import { BOARD, cardSlots } from './board/boardLayout';
import { hqAt } from './build/hqAt';
import { placeRows } from './field/placedSlots';
import type { HqRoomSize } from './hq/hqLayout';
import { KIOSK } from './kiosk/kioskLayout';
import { LOT, lotShape, lotStands } from './lots/lotLayout';
import { isLandmarkAnchor, placeAnchors } from './placeAnchors';
import { rowsIn } from './placeRegistry';

export interface SurroundingBox {
    name: string;
    /** The middle of its foot, metres (design units) from the office's centre. */
    at: readonly [number, number, number];
    size: readonly [number, number, number];
    yaw: number;
}

/** A landmark's block: as wide as its plinth, as high as its plate pins. */
const LANDMARK_WIDTH = 2.6;
/** A card lying on the board, and a fenced area on the ground, are slabs this thick. */
const SLAB = 0.1;

/** The boxes, and how many of them go without a name because it is private. */
export function worldSurroundings(places: readonly AgentWorldRow[], room: HqRoomSize, privateIds: ReadonlySet<string> = new Set()): { boxes: SurroundingBox[]; unnamed: number } {
    let unnamed = 0;
    const nameOf = (row: AgentWorldRow | undefined, fallback: string): string => {
        if (!row) return fallback;
        if (privateIds.has(row.id)) { unnamed += 1; return fallback; }
        return row.title || fallback;
    };
    const boxes: SurroundingBox[] = [];
    for (const anchor of placeAnchors(places, 1, room)) {
        const [x, , z] = anchor.position;
        const row = anchor.rows[0];
        if (isLandmarkAnchor(anchor)) boxes.push({ name: nameOf(row, anchor.kind), at: [x, 0, z], size: [LANDMARK_WIDTH, anchor.label[1], LANDMARK_WIDTH], yaw: anchor.yaw ?? 0 });
        else if (anchor.group === 'kiosk') boxes.push({ name: nameOf(row, anchor.kind ?? 'app'), at: [x, 0, z], size: [KIOSK.width, KIOSK.bodyY + KIOSK.height / 2, KIOSK.depth], yaw: 0 });
        else if (anchor.group === 'frame' && row?.object) boxes.push({ name: nameOf(row, 'area'), at: [x, 0, z], size: [row.object.width, SLAB / 2, row.object.depth], yaw: 0 });
    }
    const cards = rowsIn(places, 'card');
    const spots = placeRows(cards, (count) => cardSlots(count).map((slot) => ({ ...slot, width: BOARD.cardWidth, depth: BOARD.cardDepth })), ({ x, z, width, depth }) => ({ x, z, width, depth }));
    cards.forEach((row, i) => {
        const { x, z, width, depth } = spots[i]!;
        boxes.push({ name: nameOf(row, 'card'), at: [x, 0, z], size: [width, SLAB, depth], yaw: 0 });
    });
    const lots = rowsIn(places, 'lot');
    lotStands(lots).forEach((stand, i) => {
        const { x, z, scale, buildings } = lotShape(i, undefined, stand);
        const name = nameOf(lots[i], 'website');
        for (const { roof } of buildings) boxes.push({ name, at: [x + roof.at[0] * scale, 0, z + roof.at[2] * scale], size: [LOT.storeyFoot * scale, (roof.at[1] + LOT.roofHeight / 2) * scale, LOT.storeyFoot * scale], yaw: 0 });
    });
    // Measured from the office, wherever people moved it.
    const hq = hqAt(places);
    return { boxes: hq.x || hq.z ? boxes.map((box) => ({ ...box, at: [box.at[0] - hq.x, box.at[1], box.at[2] - hq.z] as const })) : boxes, unnamed };
}

const FACES: readonly (readonly [normal: readonly [number, number, number], corners: readonly (readonly [number, number, number])[]])[] = [
    [[1, 0, 0], [[0.5, 0, 0.5], [0.5, 0, -0.5], [0.5, 1, -0.5], [0.5, 1, 0.5]]],
    [[-1, 0, 0], [[-0.5, 0, -0.5], [-0.5, 0, 0.5], [-0.5, 1, 0.5], [-0.5, 1, -0.5]]],
    [[0, 1, 0], [[-0.5, 1, 0.5], [0.5, 1, 0.5], [0.5, 1, -0.5], [-0.5, 1, -0.5]]],
    [[0, -1, 0], [[-0.5, 0, -0.5], [0.5, 0, -0.5], [0.5, 0, 0.5], [-0.5, 0, 0.5]]],
    [[0, 0, 1], [[-0.5, 0, 0.5], [0.5, 0, 0.5], [0.5, 1, 0.5], [-0.5, 1, 0.5]]],
    [[0, 0, -1], [[0.5, 0, -0.5], [-0.5, 0, -0.5], [-0.5, 1, -0.5], [0.5, 1, -0.5]]],
];

/** One metre each way, its foot on the ground: every block is this one, stretched. */
const unitBox = (): TwinModel['meshes'][number] => ({
    positions: new Float32Array(FACES.flatMap(([, corners]) => corners.flat())),
    normals: new Float32Array(FACES.flatMap(([normal]) => [...normal, ...normal, ...normal, ...normal])),
    indices: new Uint32Array(FACES.flatMap((_, face) => [0, 1, 2, 0, 2, 3].map((corner) => face * 4 + corner))),
    material: 0,
});

/** The blocks as one embedded model with a named part each, so any 3D tool lists them by name; null when nothing stands there. */
export function surroundingsModel(id: string, name: string, boxes: readonly SurroundingBox[]): TwinModel | null {
    if (!boxes.length) return null;
    const reach = boxes.reduce((far, { at, size }) => Math.max(far, Math.abs(at[0]) + size[0] / 2, Math.abs(at[2]) + size[2] / 2), 0);
    const root: TwinNode = { name, parent: null, position: [0, 0, 0], rotation: [0, 0, 0, 1], scale: [1, 1, 1] };
    return {
        id, name, images: [], meshes: [unitBox()],
        size: [reach * 2, Math.max(...boxes.map(({ size }) => size[1])), reach * 2],
        nodes: [root, ...boxes.map((box): TwinNode => ({
            name: box.name, parent: 0, position: [...box.at], rotation: [0, Math.sin(box.yaw / 2), 0, Math.cos(box.yaw / 2)], scale: [...box.size], mesh: 0,
        }))],
        materials: [{ name: 'Massing', color: [0.5, 0.55, 0.62, 1], metalness: 0, roughness: 0.9, emissive: [0, 0, 0], doubleSided: false, alpha: 'OPAQUE', alphaCutoff: 0.5, textures: {} }],
    };
}
