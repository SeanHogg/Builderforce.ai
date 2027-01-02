/** Where the HQ stands: the middle of the world, or where people moved it. Everything that belongs to it is laid out from here. Pure. */

import type { AgentWorldRow } from '../../../viewSpec/agentWorldTypes';
import { rowsIn } from '../placeRegistry';

const HOME = { x: 0, z: 0 } as const;

/** The middle of the HQ, design units. */
export function hqAt(places: readonly Pick<AgentWorldRow, 'id' | 'landmark' | 'laid'>[]): { readonly x: number; readonly z: number } {
    return rowsIn(places, 'hq')[0]?.laid ?? HOME;
}
