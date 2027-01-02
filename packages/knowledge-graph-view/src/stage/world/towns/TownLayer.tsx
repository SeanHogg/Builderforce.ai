/**
 * The towns' world layer (`worldLayers.ts`, id `towns`): each town the host gave on its own ground, with a building for every place in
 * it (`townStands`, `townSolids`). A town is two draws, what is lit and what glows, and one more for the icons of all its installed apps; a building's own group only carries its
 * interaction tag and a box to point at, which is never drawn. The building open in the panel stands on a lit pad. The names are
 * the signs layer's plates (`placeAnchors`).
 */

import { useContext, useMemo } from 'react';
import { U } from '../../../compute/tasks/placement/levelGeometry';
import type { WorldColors } from '../../../scene/themeColors';
import type { AgentWorldRow } from '../../../viewSpec/agentWorldTypes';
import { StageBusContext } from '../../anchor/stageBus';
import { WorkspaceSiteContext } from '../hq/siteContext';
import { Part } from '../landmarks/parts';
import { PlaceTarget } from '../PlaceTarget';
import { useGroundClicks } from '../sessions/useGroundClicks';
import { MergedSolids } from '../solids/MergedSolids';
import type { WorldLayerProps } from '../worldLayers';
import type { Shape } from '../worldShapes';
import { AppFaces } from './AppFace';
import { APP_MODEL } from './townBuildings';
import { townSolids } from './townSolids';
import { townAt, townSignAt, townStands, type TownBuilding, type TownStand } from './townStands';

const NO_ROWS: readonly AgentWorldRow[] = [];

/** The pad under the open building: wider than its tile, so that it shows all round it. */
const PAD = { height: 0.08, width: 0.94, round: 0.18 } as const;

function LitPad({ building: { x, y, z, size }, color }: { building: TownBuilding; color: string }) {
    const shape: Shape = ['rounded', size * PAD.width, PAD.height, size * PAD.width, size * PAD.round];
    return <Part shape={shape} color={color} at={[x, y + PAD.height / 2, z]} surface={{ emissive: color, emissiveIntensity: 0.8 }} shadow="none" />;
}

function TownTargets({ town }: { town: TownStand }) {
    const [signX, signY, signZ] = townSignAt(town), { scale } = town;
    return <>
        <PlaceTarget row={town.row} x={signX} z={signZ} w={3.6 * scale} h={signY} d={0.5 * scale} />
        {town.buildings.map(({ row, x, z, size, height }) => <PlaceTarget key={row.id} row={row} x={x} z={z} w={size * 0.75} h={height} d={size * 0.65} />)}
    </>;
}

/** The town itself. It is built again only when it stands elsewhere or holds other places: a count that changes moves nothing. */
function TownBody({ town, world, shadows }: { town: TownStand; world: WorldColors; shadows: boolean }) {
    const { x, z, scale, row: { town: { town: id, hue } }, buildings } = town;
    const key = [id, hue, x, z, scale, ...buildings.map(({ model }) => model)].join('|');
    // eslint-disable-next-line react-hooks/exhaustive-deps
    const solids = useMemo(() => townSolids(town), [key]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
    const apps = useMemo(() => buildings.filter(({ model }) => model === APP_MODEL), [key, buildings.map(({ row }) => row.town.icon).join('|')]);
    return <>
        <MergedSolids name={`world-town-${id}`} solids={solids} tones={world} shadow={shadows ? 'both' : 'receive'} />
        {apps.length ? <AppFaces apps={apps} color={world[hue]} /> : null}
    </>;
}

export function TownLayer({ world, shadows }: WorldLayerProps) {
    const site = useContext(WorkspaceSiteContext);
    const places = site?.places ?? NO_ROWS, openId = site?.openBuilding;
    const towns = useMemo(() => townStands(places), [places]);
    // The town's ground is one flat target of its own size: its sign and its buildings win the click.
    useGroundClicks(useContext(StageBusContext), (point) => townAt(towns, point), (id) => site?.pickPlace(id));
    if (!world || !towns.length) return null;
    const open = openId ? towns.flatMap(({ buildings }) => buildings).find(({ row }) => row.id === openId) : undefined;
    return <group scale={U}>
        {towns.map((town) => <TownBody key={town.row.id} town={town} world={world} shadows={shadows} />)}
        {open ? <LitPad building={open} color={world.worldFocus} /> : null}
        {towns.map((town) => <TownTargets key={town.row.id} town={town} />)}
    </group>;
}
