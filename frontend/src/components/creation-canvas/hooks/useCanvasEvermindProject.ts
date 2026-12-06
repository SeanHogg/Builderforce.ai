/**
 * The project this board's memory belongs to.
 *
 * No 'use client' directive: a hook, imported only from inside the `CreationCanvas`
 * client boundary.
 *
 * Nodes in scope win over the rest of the board, so a scoped view reads the memory of the
 * project it is looking at. A project card names it directly; any other card may carry the
 * project it was sourced from. Null when the board references no project.
 */
import { useMemo } from 'react';
import { canvasProjectId } from '@/lib/canvasProjectRef';
import type { CreationFlowNode } from '../CreationNode';

export function useCanvasEvermindProject(
  nodes: readonly CreationFlowNode[],
  scopedNodes: readonly CreationFlowNode[],
  scopedNodeIds: ReadonlySet<string>,
): number | null {
  return useMemo(() => {
    const candidates = [...scopedNodes, ...nodes.filter((node) => !scopedNodeIds.has(node.id))];
    for (const node of candidates) {
      if (node.data.kind === 'project') {
        const numeric = canvasProjectId(node.data) ?? Number(node.data.projectId);
        if (Number.isInteger(numeric) && numeric > 0) return numeric;
      }
      const source = Number(node.data.sourceProjectId);
      if (Number.isInteger(source) && source > 0) return source;
    }
    return null;
  }, [nodes, scopedNodeIds, scopedNodes]);
}
