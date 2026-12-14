import { fileNodesOf } from '../outlineGraph';
import type { KnowledgeGraph } from '@seanhogg/builderforce-memory/knowledge';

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

const partitions = new WeakMap<KnowledgeGraph, ReadonlyMap<string, string>>();

/** Source partitions determine both floor geometry and the rooms navigation can enter. */
export function worldPartitions(graph: KnowledgeGraph): ReadonlyMap<string, string> {
    const cached = partitions.get(graph);
    if (cached) return cached;
    const byFile = new Map(fileNodesOf(graph).map((node) => [String(node.ref), node.partition || 'other']));
    partitions.set(graph, byFile);
    return byFile;
}
