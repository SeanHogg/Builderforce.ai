/**
 * The towns' world layer (`worldLayers.ts`, id `towns`): each town the host gave on its own ground, with its sign and a building for
 * every place in it (`townStands`). All of them are one instanced mesh per shape; a building's own group only carries its
 * interaction tag and a box to point at, which is never drawn. The building open in the panel stands on a lit pad. The names are
 * the signs layer's plates (`placeAnchors`).
 */

import { useContext, useMemo } from 'react';
import { U } from '../../../compute/tasks/placement/levelGeometry';
import type { AgentWorldRow } from '../../../viewSpec/agentWorldTypes';
import { StageBusContext } from '../../anchor/stageBus';
import { WorkspaceSiteContext } from '../hq/siteContext';
import { Part } from '../landmarks/parts';
import { placeHandle } from '../placeHandle';
import { useGroundClicks } from '../sessions/useGroundClicks';
import { InstancedSolids } from '../solids/InstancedSolids';
import type { WorldLayerProps } from '../worldLayers';
import { UNIT_BOX, useShapeGeometry, type Shape } from '../worldShapes';
import { PAVING, TOWN_SIGN_TOP, townAt, townSignAt, townSolids, townStands, type TownBuilding, type TownStand } from './townStands';

const NO_ROWS: readonly AgentWorldRow[] = [];

/** The pad under the open building: as wide as its lot, just above the paving. */
const PAD_HEIGHT = 0.08;

function LitPad({ building: { x, z, size }, color }: { building: TownBuilding; color: string }) {
    const shape: Shape = ['box', size * 0.94, PAD_HEIGHT, size * 0.94];
    return <Part shape={shape} color={color} at={[x, PAVING + PAD_HEIGHT / 2, z]} surface={{ emissive: color, emissiveIntensity: 0.8 }} shadow="none" />;
}

/** What a person can point at, tagged: a box as large as the object, never drawn. */
function Target({ row, x, z, w, h, d }: { row: AgentWorldRow; x: number; z: number; w: number; h: number; d: number }) {
    const box = useShapeGeometry(UNIT_BOX);
    const tag = useMemo(() => placeHandle(row), [row]);
    return <group name={row.id} userData={tag}><mesh visible={false} geometry={box} position={[x, h / 2, z]} scale={[w, h, d]} /></group>;
}

function TownTargets({ town }: { town: TownStand }) {
    const sign = townSignAt(town), { scale } = town;
    return <>
        <Target row={town.row} {...sign} w={3.6 * scale} h={TOWN_SIGN_TOP * scale} d={0.5 * scale} />
        {town.buildings.map(({ row, x, z, size, height }) => <Target key={row.id} row={row} x={x} z={z} w={size * 0.75} h={height} d={size * 0.65} />)}
    </>;
}

export function TownLayer({ world, shadows }: WorldLayerProps) {
    const site = useContext(WorkspaceSiteContext);
    const places = site?.places ?? NO_ROWS, openId = site?.openId;
    const towns = useMemo(() => townStands(places), [places]);
    const solids = useMemo(() => townSolids(towns), [towns]);
    // The town's ground is one flat target of its own size: its sign and its buildings win the click.
    useGroundClicks(useContext(StageBusContext), (point) => townAt(towns, point), (id) => site?.pickPlace(id));
    if (!world || !towns.length) return null;
    const open = openId ? towns.flatMap(({ buildings }) => buildings).find(({ row }) => row.id === openId) : undefined;
    return <group scale={U}>
        <InstancedSolids name="world-towns" solids={solids} tones={world} shadow={shadows ? 'both' : 'receive'} />
        {open ? <LitPad building={open} color={world.worldFocus} /> : null}
        {towns.map((town) => <TownTargets key={town.row.id} town={town} />)}
    </group>;
}
