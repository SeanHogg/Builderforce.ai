/**
 * What a person can point at where a place is drawn by a mesh it shares with others (a town's buildings, the board's objects): a box
 * as large as the place, tagged as it and never drawn. Design units.
 */

import { useMemo } from 'react';
import type { AgentWorldRow } from '../../viewSpec/agentWorldTypes';
import { placeHandle } from './placeHandle';
import { UNIT_BOX, useShapeGeometry } from './worldShapes';

export function PlaceTarget({ row, x, z, w, h, d }: { row: AgentWorldRow; x: number; z: number; w: number; h: number; d: number }) {
    const box = useShapeGeometry(UNIT_BOX);
    const tag = useMemo(() => placeHandle(row), [row]);
    return <group name={row.id} userData={tag}><mesh visible={false} geometry={box} position={[x, h / 2, z]} scale={[w, h, d]} /></group>;
}
