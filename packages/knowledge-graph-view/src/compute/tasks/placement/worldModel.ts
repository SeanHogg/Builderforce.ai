import type { KnowledgeGraph } from '@seanhogg/builderforce-memory/knowledge';
import { WORLD_GEOMETRY, type WorldBuildingInput, type WorldDistrictInput, type WorldModel, type WorldRoomInput } from '@builderforce/agent-world/placement';
import { pathOf } from '../../../graphModel';
import { bandTitleIn } from '../../../surface/bands';
import { layerRank } from '../../../surface/layers';
import { fileNodesOf, tailOf } from '../../../surface/outlineGraph';
import { worldPartitions } from '../../../surface/transit/worldFloor';
import type { DrillFrame } from '../../../surface/transit/drillView';
import type { StageModel } from '../stageModel';

interface District { id: string; label: string; buildings: WorldBuildingInput[] }

/** The survey groups real file refs by their station and architectural partition.
 * Districts occupy paired lots around the plaza. Rows grow to fit their largest district.
 */
export function graphWorld(g: KnowledgeGraph, model: StageModel, hidden: ReadonlySet<string>, frame: Pick<DrillFrame, 'ref' | 'level'> | null): WorldModel {
    const files = new Map(fileNodesOf(g).map(node => [String(node.ref), node]));
    const partitions = worldPartitions(g);
    const districts = new Map<string, District>();
    const seen = new Set<string>();
    for (const station of model.stations.stations) {
        if (hidden.has(station.id)) continue;
        const root = (pathOf(station.refs[0] ?? '') ?? '').split('/');
        const districtId = station.app || station.system || (root.length > 1 ? root[0]! : '');
        if (frame?.level === 'system' && frame.ref !== districtId && frame.ref !== station.system) continue;
        if (frame?.level === 'app' && frame.ref !== districtId && frame.ref !== station.app) continue;
        const layers = new Map<string, WorldRoomInput[]>();
        for (const id of station.refs) {
            const file = files.get(id);
            if (!file || seen.has(id)) continue;
            seen.add(id);
            const partition = partitions.get(id) ?? 'other';
            const rooms = layers.get(partition) ?? [];
            rooms.push({ id, label: file.label || tailOf(pathOf(id) ?? id) });
            layers.set(partition, rooms);
        }
        if (!layers.size) continue;
        const district = districts.get(districtId) ?? { id: districtId, label: districtId || model.strings.root || '', buildings: [] };
        district.buildings.push({
            id: station.id, label: station.name,
            layers: [...layers].sort(([a], [b]) => (layerRank(a) ?? Infinity) - (layerRank(b) ?? Infinity) || a.localeCompare(b)).map(([id, rooms]) => ({
                id, label: bandTitleIn(model.strings, id), rooms,
            })),
        });
        districts.set(districtId, district);
    }
    const result: WorldDistrictInput[] = [];
    const lots = [...districts.values()];
    let z = -8, previousHalf = 0;
    for (let i = 0; i < lots.length; i += 2) {
        const row = lots.slice(i, i + 2);
        const half = Math.max(...row.map(lot => (Math.ceil(lot.buildings.length / WORLD_GEOMETRY.districtColumns) *
            WORLD_GEOMETRY.buildingPitch + WORLD_GEOMETRY.districtPadding) / 2));
        if (i) z += Math.max(23, previousHalf + half + WORLD_GEOMETRY.buildingPitch);
        row.forEach((lot, column) => result.push({ ...lot, x: ((column + i / 2) % 2 ? 25 : -25), z }));
        previousHalf = half;
    }
    return { districts: result };
}
