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

/* ---- Packing (the mockup's `declutterPlates`, M:1767-1824): plates move, they do not vanish. ---- */

/** A screen rectangle in stage pixels: something already drawn there (HUD chrome, a sign, a packed plate). */
export interface ScreenBox {
  x0: number;
  x1: number;
  y0: number;
  y1: number;
}

/** How small a plate has become: full, name only, or a dot with the name's first word beside it. */
export type PlateCompact = "" | "name" | "dot";

/** One plate to pack. `ax, ay` is the point above the head, `fy` the feet (stage pixels). */
export interface PackItem {
  id: string;
  ax: number;
  ay: number;
  fy: number;
  /** The plate's measured size, and what sits above it (an ask card or a speech bubble; 0 × 0 when nothing). */
  pw: number;
  ph: number;
  ew: number;
  eh: number;
  /** Something sits above the plate (placed even before it is measured); absent ⇒ when it has a size. */
  extra?: boolean;
  /** Higher packs first and keeps the spot nearest its figure (selected, waiting, a lead, an ask on show). */
  rank: number;
  /** Distance from the camera: the nearer plate draws on top. */
  depth: number;
}

/** What a plate remembers between frames: its eased offset and its compact mode (with when it last changed). */
export interface PackMemory {
  dy: number | null;
  mode: PlateCompact;
  modeAt: number;
}

export interface PackStage {
  width: number;
  height: number;
  /** The free stage starts here (an open panel overlays the left of the stage). */
  left?: number;
}

export interface PackOptions {
  /** Milliseconds (performance.now()): the compact modes' hysteresis. */
  now: number;
  /** 0..1 of the way to the packed spot this frame; 1 snaps. */
  ease: number;
  /** Plates past this many (by rank) are dots. */
  limit?: number;
}

export interface PackedPlate {
  id: string;
  /** The plate's bottom-centre (it draws at translate(-50%, -100%)). */
  left: number;
  top: number;
  /** Packed below the figure: the leader line runs up. */
  flip: boolean;
  /** Leader-line length to the figure, px. */
  lead: number;
  mode: PlateCompact;
  zIndex: number;
  /** Where what sits above the plate goes (its bottom-centre), its arrow side and the arrow's x inside it. */
  extra: { left: number; top: number; dir: "down" | "up"; arrow: number } | null;
  memory: PackMemory;
}

/** Stage margin, px: nothing packs closer to an edge. */
const EDGE = 8;
/** Gap between a plate and the card or bubble above it, px. */
const STACK_GAP = 8;
/** A plate pushed this far from its figure shrinks a step; it grows back once within {@link GROW_PX}. */
const SHRINK_PX = 140;
const GROW_PX = 50;
const SHRINK_AFTER_MS = 400;
const GROW_AFTER_MS = 2500;
/** The leader line never runs longer than this, px. */
const LEAD_MAX = 90;
/** A packed stack starting higher than this would leave the top of the stage: it flips below the figure. */
const TOP_ROOM = 4;

export const clampTo = (value: number, min: number, max: number): number => Math.min(Math.max(value, min), max);

/** The horizontal span a plate and the card above it cover (each clamped inside the free stage). */
function packSpan(ax: number, pw: number, ew: number, width: number, left: number): [number, number] {
  const pc = clampTo(ax, left + EDGE + pw / 2, width - EDGE - pw / 2);
  if (!ew) return [pc - pw / 2, pc + pw / 2];
  const ec = clampTo(ax, left + EDGE + ew / 2, width - EDGE - ew / 2);
  return [Math.min(pc - pw / 2, ec - ew / 2), Math.max(pc + pw / 2, ec + ew / 2)];
}

const hits = (r: ScreenBox, x0: number, x1: number, y0: number, y1: number, pad: number): boolean =>
  x0 < r.x1 + pad && x1 > r.x0 - pad && y0 < r.y1 + pad && y1 > r.y0 - pad;

/** The next compact mode: shrink a step when pushed far, grow back only when well clear (hysteresis). */
export function nextCompact(mode: PlateCompact, modeAt: number, distance: number, now: number): PlateCompact {
  if (distance > SHRINK_PX && now - modeAt > SHRINK_AFTER_MS && mode !== "dot") return mode ? "dot" : "name";
  if (distance < GROW_PX && mode && now - modeAt > GROW_AFTER_MS) return "";
  return mode;
}

/** The first word of a name: what a dot says beside it. */
export const firstWord = (name: string): string => name.trim().split(/\s+/)[0] ?? "";

/**
 * Packs every plate (with its card or bubble as ONE rectangle) above its figure, around what is already drawn (`occupied`):
 * stacked upward with a leader line, flipped below the figure when the stack would leave the top, shrunk to a name and then a
 * dot when pushed far, eased toward the packed spot but never drawn over something already placed. Higher rank packs first;
 * the nearer plate draws on top. Pure.
 */
export function packPlates(
  items: readonly PackItem[],
  stage: PackStage,
  occupied: readonly ScreenBox[],
  memory: ReadonlyMap<string, PackMemory>,
  options: PackOptions,
): PackedPlate[] {
  const L = stage.left ?? 0, sw = stage.width;
  const order = [...items].sort((a, b) => b.rank - a.rank || a.depth - b.depth || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  const byDepth = [...items].sort((a, b) => b.depth - a.depth).map((item) => item.id);
  const placed: ScreenBox[] = [...occupied];
  const limit = options.limit ?? Number.POSITIVE_INFINITY;
  return order.map((item, index) => {
    const { ax, ay, fy, pw, ph, ew, eh } = item;
    const [x0, x1] = packSpan(ax, pw, ew, sw, L);
    const tall = ph + (eh ? eh + STACK_GAP : 0);
    const settle = (above: boolean): number => {
      let y0 = above ? ay - tall : fy + 6;
      for (let pass = 0, moved = true; moved && pass < 16; pass++) {
        moved = false;
        for (const r of placed) if (hits(r, x0, x1, y0, y0 + tall, 2)) { y0 = above ? r.y0 - 3 - tall : r.y1 + 3; moved = true; }
      }
      return y0;
    };
    let y0 = settle(true);
    const above = y0 >= TOP_ROOM;
    if (!above) y0 = settle(false);
    const prev = memory.get(item.id);
    const modeAt = prev?.modeAt ?? 0;
    const stepped = nextCompact(prev?.mode ?? "", modeAt, Math.abs(y0 - (ay - tall)), options.now);
    const mode: PlateCompact = index >= limit ? "dot" : stepped;
    const want = (above ? y0 + tall : y0 + ph) - ay;
    let dy = prev?.dy == null || options.ease >= 1 ? want : prev.dy + (want - prev.dy) * options.ease;
    let top = ay + dy;
    let gy0 = above ? top - tall : top - ph;
    // Never DRAWN over something already placed: the eased spot is kept only while it is clear.
    if (placed.some((r) => hits(r, x0, x1, gy0, gy0 + tall, 0))) {
      dy = want;
      top = ay + want;
      gy0 = above ? top - tall : top - ph;
    }
    placed.push({ x0, x1, y0: gy0, y1: gy0 + tall });
    const extra = item.extra ?? (ew > 0 || eh > 0) ? (() => {
      const left = clampTo(ax, L + EDGE + ew / 2, sw - EDGE - ew / 2);
      return { left, top: above ? top - ph - STACK_GAP : top + STACK_GAP + eh, dir: above ? "down" as const : "up" as const,
        arrow: clampTo(ax - (left - ew / 2), 14, Math.max(14, ew - 14)) };
    })() : null;
    return {
      id: item.id,
      left: clampTo(ax, L + EDGE + pw / 2, sw - EDGE - pw / 2),
      top,
      flip: !above,
      lead: Math.min(LEAD_MAX, Math.max(0, above ? -dy - 4 : top - ph - fy - 4)),
      mode,
      zIndex: 10 + byDepth.indexOf(item.id),
      extra,
      memory: { dy, mode, modeAt: mode !== (prev?.mode ?? "") ? options.now : modeAt },
    };
  });
}
