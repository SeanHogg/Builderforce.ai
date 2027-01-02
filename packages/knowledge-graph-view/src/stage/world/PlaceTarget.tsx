/**
 * What a person can point at where a place is drawn by a mesh it shares with others (a town's buildings, the board's objects): a box
 * as large as the place, tagged as it and never drawn. A place that is high only in its middle is two boxes of one tag, so the air over
 * its sides belongs to what stands behind it. Design units.
 */

import { useMemo } from 'react';
import type { AgentWorldRow } from '../../viewSpec/agentWorldTypes';
import { placeHandle } from './placeHandle';
import { UNIT_BOX, useShapeGeometry } from './worldShapes';

/** A box that stands on the ground. */
export interface TargetSize { readonly w: number; readonly h: number; readonly d: number }

export function PlaceTarget({ row, x, z, w, h, d, middle }: TargetSize & { row: AgentWorldRow; x: number; z: number; middle?: TargetSize }) {
    const box = useShapeGeometry(UNIT_BOX), apart = !!middle;
    const tag = useMemo(() => placeHandle(row, undefined, apart ? { apart } : {}), [row, apart]);
    const standing = (size: TargetSize) => <mesh visible={false} geometry={box} position={[x, size.h / 2, z]} scale={[size.w, size.h, size.d]} />;
    return <group name={row.id} userData={tag}>{standing({ w, h, d })}{middle && standing(middle)}</group>;
}
