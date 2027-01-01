import { carriedNodeIds } from './canvasCarriedNodes';
import { CANVAS_OBJECT_GAP, canvasNodeDimensions, canvasPlacementUnlocked, freeCanvasSlot } from './creationCanvasLayout';
import type { CreationFlowNode } from './CreationNode';

/** Room left under a frame's title, and round what it holds. */
const TITLE = 70;
const PADDING = 40;

/**
 * Puts objects inside a frame. Containment IS where an object stands, so each is moved to a free spot in the frame (bringing what it
 * carries), and the frame grows down when it has no room left. Locked objects stay. Returns the same nodes when nothing moved.
 */
export function moveNodesIntoFrame(nodes: CreationFlowNode[], ids: readonly string[], frameId: string, memberIdsOf: (frameId: string) => readonly string[]): { nodes: CreationFlowNode[]; moved: string[] } {
  const frame = nodes.find((node) => node.id === frameId && node.data.kind === 'frame');
  if (!frame) return { nodes, moved: [] };
  const inside = new Set(memberIdsOf(frameId));
  let next = nodes;
  const moved: string[] = [];
  for (const id of ids) {
    const node = next.find((one) => one.id === id);
    if (!node || id === frameId || inside.has(id) || !canvasPlacementUnlocked(node) || carriedNodeIds(next, id, memberIdsOf).includes(frameId)) continue;
    const size = canvasNodeDimensions(node);
    const box = canvasNodeDimensions(next.find((one) => one.id === frameId)!);
    const at = freeCanvasSlot(next.filter((one) => one.id !== id), { x: frame.position.x + PADDING, y: frame.position.y + TITLE }, size, { gap: CANVAS_OBJECT_GAP, wrapWidth: box.width - PADDING * 2 });
    const dx = at.x - node.position.x;
    const dy = at.y - node.position.y;
    const along = new Set([id, ...carriedNodeIds(next, id, memberIdsOf)]);
    const grown = {
      width: Math.max(box.width, size.width + PADDING * 2),
      height: Math.max(box.height, at.y + size.height + PADDING - frame.position.y),
    };
    next = next.map((one) => {
      if (one.id === frameId) return grown.width === box.width && grown.height === box.height ? one : { ...one, ...grown, measured: grown, style: { ...one.style, ...grown } };
      return along.has(one.id) ? { ...one, position: { x: one.position.x + dx, y: one.position.y + dy } } : one;
    });
    moved.push(id);
  }
  return { nodes: next, moved };
}
