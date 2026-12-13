/**
 * Name-plate declutter. Greedy: higher priority keeps the plate; a later plate that overlaps a
 * kept one hides. Past the cap, plates collapse to a dot so the handle remains without a label.
 * Pure. The mockup's `declutterPlates` is the reference; this is the same rule on projected rects.
 */
import { PLATE_CHAR_PX, PLATE_HEIGHT_PX, PLATE_LIMIT, PLATE_OVERLAP, PLATE_PAD_PX } from "./constants.js";
import type { DeclutteredPlate, LayerAgent, PlateRect } from "./types.js";

export interface DeclutterOptions {
  limit?: number;
  /** Fraction of the smaller plate. At or above this, the lower plate loses. */
  overlap?: number;
}

function intersectionRatio(a: PlateRect, b: PlateRect): number {
  const width = Math.max(0, Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x));
  const height = Math.max(0, Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y));
  const area = width * height;
  if (area === 0) return 0;
  const smaller = Math.min(a.width * a.height, b.width * b.height);
  return smaller === 0 ? 0 : area / smaller;
}

/** Screen rect for a name, before the DOM measures it. Missing projections are omitted. */
export function namePlateRects(
  agents: readonly LayerAgent[],
  projected: ReadonlyMap<string, { x: number; y: number }>,
  priorityOf: (agent: LayerAgent) => number = (agent) => (agent.waiting ? 2 : 1),
): PlateRect[] {
  const rects: PlateRect[] = [];
  for (const agent of agents) {
    const at = projected.get(agent.id);
    if (!at) continue;
    const label = agent.name?.trim() || agent.role || agent.id;
    rects.push({
      id: agent.id,
      x: at.x,
      y: at.y,
      width: PLATE_PAD_PX + label.length * PLATE_CHAR_PX,
      height: PLATE_HEIGHT_PX,
      priority: priorityOf(agent),
    });
  }
  return rects;
}

/**
 * Which plates stay. Order of `plates` does not matter: priority, then id, decides.
 * A plate past `limit` is a dot (still pickable). An overlapped plate is hidden.
 */
export function declutterPlates(plates: readonly PlateRect[], options: DeclutterOptions = {}): DeclutteredPlate[] {
  const limit = options.limit ?? PLATE_LIMIT;
  const overlap = options.overlap ?? PLATE_OVERLAP;
  const ranked = [...plates].sort((a, b) => b.priority - a.priority || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  const kept: PlateRect[] = [];
  const result = new Map<string, DeclutteredPlate>();
  for (const plate of ranked) {
    const hits = kept.some((other) => intersectionRatio(plate, other) > overlap);
    if (hits) {
      result.set(plate.id, { id: plate.id, visible: false, dot: false });
      continue;
    }
    if (kept.length >= limit) {
      result.set(plate.id, { id: plate.id, visible: true, dot: true });
      continue;
    }
    kept.push(plate);
    result.set(plate.id, { id: plate.id, visible: true, dot: false });
  }
  return plates.map((plate) => result.get(plate.id) ?? { id: plate.id, visible: false, dot: false });
}
