import type { KnowledgeGraph } from '@seanhogg/builderforce-memory/knowledge';
import { WORLD_GEOMETRY, sumChanges, type WorldBuildingInput, type WorldChanges, type WorldDistrictInput, type WorldModel, type WorldRoomInput } from '@builderforce/agent-world/placement';
import { pathOf } from '../../../graphModel';
import { bandTitleIn } from '../../../surface/bands';
import { layerRank } from '../../../surface/layers';
import { fileNodesOf, tailOf } from '../../../surface/outlineGraph';
import { groupWorldStations } from '../../../surface/transit/worldBuilding';
import { worldDistrictId, worldPartitions } from '../../../surface/transit/worldFloor';
import type { DrillFrame } from '../../../surface/transit/drillView';
import { heightReadings, NATURAL_HEIGHTS, type BuildingHeight } from './buildingHeight';
import type { StageModel } from '../stageModel';
import type { WorldFileChange } from './request';

/** The first two rows flank the plaza even before any code is mapped (mockup DISTRICTS). */
export const DISTRICT_GRID = { side: 25, firstZ: -8, pitch: 23 } as const;

interface District { id: string; label: string; buildings: WorldBuildingInput[] }

/** The survey groups real file refs by their station and architectural partition.
 * Districts occupy paired lots around the plaza. Rows grow to fit their largest district.
 * A building carries its files' working changes summed (`sumChanges`): its caption reads `orders +12 −3`.
 */
export function graphWorld(g: KnowledgeGraph, model: StageModel, hidden: ReadonlySet<string>, frame: Pick<DrillFrame, 'ref' | 'level'> | null, metric?: BuildingHeight,
    changes?: readonly WorldFileChange[]): WorldModel {
    const files = new Map(fileNodesOf(g).map((node, order) => [String(node.ref), { node, order }]));
    const partitions = worldPartitions(g);
    const districts = new Map<string, District>();
    const seen = new Set<string>();
    const counts: ReadonlyMap<string, WorldChanges> | undefined = changes?.length ? new Map(changes.map(([ref, add, del]) => [ref, { add, del }])) : undefined;
    for (const building of groupWorldStations(model.stations).buildings) {
        const visible = building.stations.filter(s => !hidden.has(s.id));
        if (!visible.length) continue;
        const station = model.stations.byId.get(building.id)!;
        const districtId = worldDistrictId(station);
        if (frame?.level === 'system' && frame.ref !== districtId && frame.ref !== station.system) continue;
        if (frame?.level === 'app' && frame.ref !== districtId && frame.ref !== station.app) continue;
        const layers = new Map<string, WorldRoomInput[]>();
        // A station ranks files by use. The source graph retains the authored order of rooms and custom storeys.
        const refs = visible.flatMap(s => s.refs).sort((a, b) => (files.get(a)?.order ?? Infinity) - (files.get(b)?.order ?? Infinity));
        for (const id of refs) {
            const file = files.get(id)?.node;
            if (!file || seen.has(id)) continue;
            seen.add(id);
            const partition = partitions.get(id) ?? 'other';
            const rooms = layers.get(partition) ?? [];
            rooms.push({ id, label: file.label || tailOf(pathOf(id) ?? id) });
            layers.set(partition, rooms);
        }
        if (!layers.size) continue;
        const district = districts.get(districtId) ?? { id: districtId, label: districtId || model.strings.root || '', buildings: [] };
        const change = counts && sumChanges([...layers.values()].flatMap(rooms => rooms.map(room => room.id)), counts);
        district.buildings.push({
            id: building.id, label: building.name, ...(change && change.add + change.del ? { changes: change } : {}),
            layers: [...layers].sort(([a], [b]) => (layerRank(a) ?? Infinity) - (layerRank(b) ?? Infinity)).map(([id, rooms]) => ({
                id, label: bandTitleIn(model.strings, id), rooms,
            })),
        });
        districts.set(districtId, district);
    }
    const result: WorldDistrictInput[] = [];
    const lots = [...districts.values()];
    // A natural reading (Layers) is the building's own storeys: it stands as built, unscaled.
    if (metric && !NATURAL_HEIGHTS.has(metric)) {
        const buildings = lots.flatMap(lot => lot.buildings);
        const children = buildings.map(b => ({
            refs: b.layers.flatMap(l => l.rooms.map(r => r.id)),
        }));
        const values = heightReadings(g, { below: node => node.refs.length > 1 ? node.refs.map(id => ({ refs: [id] })) : [] }, children, metric);
        const peak = values.reduce((max, value) => Math.max(max, value), 0);
        if (peak) buildings.forEach((building, index) => {
            building.heightScale = 0.5 + (values[index] ?? 0) / peak;
        });
    }
    let z: number = DISTRICT_GRID.firstZ, previousHalf = 0;
    for (let i = 0; i < lots.length; i += 2) {
        const row = lots.slice(i, i + 2);
        const half = Math.max(...row.map(lot => (Math.ceil(lot.buildings.length / WORLD_GEOMETRY.districtColumns) *
            WORLD_GEOMETRY.buildingPitch + WORLD_GEOMETRY.districtPadding) / 2));
        if (i) z += Math.max(DISTRICT_GRID.pitch, previousHalf + half + WORLD_GEOMETRY.buildingPitch);
        row.forEach((lot, column) => result.push({ ...lot, x: ((column + i / 2) % 2 ? DISTRICT_GRID.side : -DISTRICT_GRID.side), z }));
        previousHalf = half;
    }
    return { districts: result };
}
