import { pathOf } from '../../graphModel';
import type { Station, StationModel } from '../stations';
import { groupWorldStations } from './worldBuilding';
import { weakMemo } from '../../memo';
import { fileNodesOf } from '../outlineGraph';
import type { KnowledgeGraph } from '@seanhogg/builderforce-memory/knowledge';

export function worldDistrictId(station: Pick<Station, 'app' | 'system' | 'refs'>): string {
    if (station.app) return station.app;
    if (station.system) return station.system;
    const path = pathOf(station.refs[0] ?? '') ?? '';
    const slash = path.indexOf('/');
    return slash > 0 ? path.slice(0, slash) : '';
}

export function worldLayerRef(buildingId: string, layerId: string): string {
    return JSON.stringify([buildingId, layerId]);
}

export function parseWorldLayerRef(ref: string): { buildingId: string; layerId: string } | null {
    if (!ref.startsWith('["')) return null;
    try {
        const parts: unknown = JSON.parse(ref);
        return Array.isArray(parts) && parts.length === 2 && typeof parts[0] === 'string' && typeof parts[1] === 'string'
            ? { buildingId: parts[0], layerId: parts[1] } : null;
    } catch (error) {
        console.warn('Invalid Agent World floor reference', error);
        return null;
    }
}

/** Source partitions determine both floor geometry and the rooms navigation can enter. */
export const worldPartitions = weakMemo(
    (graph: KnowledgeGraph): ReadonlyMap<string, string> =>
        new Map(fileNodesOf(graph).map((node) => [String(node.ref), node.partition || 'other'])),
    (graph) => graph,
);

export function worldFloorFiles(graph: KnowledgeGraph, world: StationModel, buildingId: string, layerId: string): string[] {
    const partitions = worldPartitions(graph);
    const building = groupWorldStations(world).byStation.get(buildingId);
    return building?.stations.flatMap((station) => station.refs.filter((ref) => partitions.get(ref) === layerId)) ?? [];
}
