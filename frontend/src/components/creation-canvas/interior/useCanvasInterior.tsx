/*
 * No `'use client'`: a hook, imported only from inside the `CreationCanvas` client boundary.
 */
import { useCallback, useMemo } from 'react';
import type { InteriorSource } from '@builderforce/knowledge-graph-view';
import { nodeIdOfPlace, objectPlaceId } from '@/lib/canvas/worldPlaceIds';
import { idsKey, idsOfKey } from '@/lib/brain/worldToolPlace';
import { useCanvasBoardBridge } from '../canvasBoardBridge';
import { useCanvasGraph } from '../canvasBoardSlices';
import type { CreationFlowNode } from '../CreationNode';
import shellStyles from '../CreationCanvas.module.css';
import { anatomyFieldEditor } from './AnatomyFieldEditor';
import { useInteriorSource, type InteriorPlaces } from './useInteriorSource';

/** The open board's objects, as places to go inside. `shown` are the ones standing in the World now. */
export function useCanvasInterior(shown: readonly CreationFlowNode[], projectId: number | null): InteriorSource {
  const { nodes, edges } = useCanvasGraph();
  const graph = useMemo(() => ({ nodes, edges }), [nodes, edges]);
  const shownKey = idsKey(shown.map((node) => node.id));
  const places = useMemo<InteriorPlaces>(() => {
    const standing = new Set(idsOfKey(shownKey));
    return { objectOf: nodeIdOfPlace, placeOf: (objectId) => (standing.has(objectId) ? objectPlaceId(objectId) : null) };
  }, [shownKey]);
  const patch = useCanvasBoardBridge()?.edits?.patch;
  const editor = useCallback<NonNullable<InteriorSource['editor']>>((placeId, name, label) => {
    const node = nodes.find(({ id }) => id === nodeIdOfPlace(placeId));
    return node && patch ? anatomyFieldEditor(node.data, name, label, (next) => patch(node.id, next)) : null;
  }, [nodes, patch]);
  return useInteriorSource({ graph, places, projectId, editor, themeClass: shellStyles.canvasPortal });
}
