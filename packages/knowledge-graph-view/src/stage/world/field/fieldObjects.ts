/** The objects standing on the field: the place rows a person's own arrangement gives a position (`AgentWorldRow.object`). Pure. */

import type { AgentWorldRow } from '../../../viewSpec/agentWorldTypes';
import type { WorldObjectEdge, WorldObjectPlacement } from '../../../viewSpec/worldEditing';
import { edgeCurve, type EdgeCurve } from './edgePaths';
import { previewRect, type FieldPreviewState } from './fieldPreview';

export interface FieldObject { row: AgentWorldRow; at: WorldObjectPlacement }
export type FieldObjects = ReadonlyMap<string, FieldObject>;

export function fieldObjects(places: readonly AgentWorldRow[]): FieldObjects {
    const objects = new Map<string, FieldObject>();
    for (const row of places) if (row.object) objects.set(row.id, { row, at: row.object });
    return objects;
}

/** Each connection's path as the objects stand now; none for an end that is not on the field, or for two that overlap. */
export function fieldCurves(edges: readonly WorldObjectEdge[], objects: FieldObjects, state: Pick<FieldPreviewState, 'offsets' | 'size'>): (EdgeCurve | null)[] {
    return edges.map((edge) => {
        const from = objects.get(edge.from), to = objects.get(edge.to);
        return from && to ? edgeCurve(previewRect(edge.from, from.at, state), previewRect(edge.to, to.at, state), edge.straight) : null;
    });
}
