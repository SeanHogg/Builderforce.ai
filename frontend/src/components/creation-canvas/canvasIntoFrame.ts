import { carriedNodesOf } from './canvasCarriedNodes';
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
  // A move changes where a node stands, never its place in the list or what it carries: both are indexed once.
  const indexOf = new Map(nodes.map((node, index) => [node.id, index]));
  const frameAt = indexOf.get(frameId);
  const frame = frameAt === undefined ? undefined : nodes[frameAt];
  if (frameAt === undefined || frame?.data.kind !== 'frame') return { nodes, moved: [] };
  const inside = new Set(memberIdsOf(frameId));
  const carriedBy = carriedNodesOf(nodes, memberIdsOf);
  const next = [...nodes];
  const moved: string[] = [];
  for (const id of ids) {
    const at = indexOf.get(id);
    if (at === undefined || id === frameId || inside.has(id) || !canvasPlacementUnlocked(next[at]!)) continue;
    const along = new Set([id, ...carriedBy(id)]);
    if (along.has(frameId)) continue;
    const node = next[at]!;
    const size = canvasNodeDimensions(node);
    const holder = next[frameAt]!;
    const box = canvasNodeDimensions(holder);
    const slot = freeCanvasSlot(next, { x: frame.position.x + PADDING, y: frame.position.y + TITLE }, size, { movingId: id, gap: CANVAS_OBJECT_GAP, wrapWidth: box.width - PADDING * 2 });
    const dx = slot.x - node.position.x;
    const dy = slot.y - node.position.y;
    const grown = {
      width: Math.max(box.width, size.width + PADDING * 2),
      height: Math.max(box.height, slot.y + size.height + PADDING - frame.position.y),
    };
    if (grown.width !== box.width || grown.height !== box.height) next[frameAt] = { ...holder, ...grown, measured: grown, style: { ...holder.style, ...grown } };
    for (const one of along) {
      const index = indexOf.get(one)!;
      const { position } = next[index]!;
      next[index] = { ...next[index]!, position: { x: position.x + dx, y: position.y + dy } };
    }
    moved.push(id);
  }
  return { nodes: moved.length ? next : nodes, moved };
}
