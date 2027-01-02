/**
 * What a person puts on the ground in Build (`Decoration`), as the solids it is drawn with: the same pine and lamp as the island's own,
 * and flat pieces of path, plaza, grass, sand and water. They are drawn as one instanced mesh for each shape, so a hundred of them are no
 * more draws than one. Design units. Pure.
 */

import { decorationRect, type Decoration, type DecorationKind } from '@builderforce/creation-canvas-contract';
import { fnv1a32, mulberry32 } from '@builderforce/code/hash';
import type { WorldTone } from '../../../scene/themeTokens';
import { lamp, pine, type ScenerySolid } from '../terrain/sceneryPieces';

const PINE_SIZE = 1.1, LAMP_SIZE = 1.6, EDGE = 0.3;

/** A flat piece: what it is laid on, and its top a little smaller, each at its own height so that a path over grass is seen. */
const FLAT: Readonly<Record<Exclude<DecorationKind, 'pine' | 'lamp'>, { under: WorldTone; top: WorldTone; y: number; unlit?: true }>> = {
    sand: { under: 'dune', top: 'sand', y: 0.03 },
    grass: { under: 'meadowDeep', top: 'meadowMid', y: 0.04 },
    water: { under: 'sandWet', top: 'seaBright', y: 0.05, unlit: true },
    plaza: { under: 'townRoadEdge', top: 'townRoad', y: 0.07 },
    path: { under: 'townRoadEdge', top: 'townRoad', y: 0.09 },
};

const slab = (tone: WorldTone, x: number, y: number, z: number, w: number, d: number, unlit?: true): ScenerySolid =>
    ({ shape: 'box', tone, x, y, z, w, h: 0.03, d, turn: 0, ...(unlit && { unlit }) });

/** `id` gives a pine its own turn and colours, the same ones in every browser. */
export function decorationSolids(id: string, piece: Decoration): ScenerySolid[] {
    const { kind, x, z } = piece;
    if (kind === 'pine') return pine(x, z, PINE_SIZE, mulberry32(fnv1a32(id)));
    if (kind === 'lamp') return lamp(x, z, LAMP_SIZE);
    const { under, top, y, unlit } = FLAT[kind], { w, h } = decorationRect(piece);
    return [slab(under, x, y, z, w, h), slab(top, x, y + 0.02, z, w - EDGE, h - EDGE, unlit)];
}
