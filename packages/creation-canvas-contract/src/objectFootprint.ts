/**
 * How much of a board an object covers, px: by its kind until somebody gave it a size, and the box round all of a board's objects.
 * The server measures a board with it when it stores one, and the client the board it has open, so both find the same size. Pure.
 */

const DEFAULT_WIDTH_BY_KIND: Readonly<Record<string, number>> = { agent: 285, chat: 280, evaluation: 650, diagnostics: 720, staff: 245 };

const WIDE_KINDS: ReadonlySet<string> = new Set([
  'workflow', 'website', 'prototype', 'dashboard', 'chart', 'report', 'roadmap',
  'slides', 'document', 'diagram', 'prd', 'code', 'table', 'spreadsheet', 'featureSummary',
  'mockupSet', 'evermind', 'projectComparison', 'frame',
  'pitch', 'pitchScorecard', 'pitchQa', 'pitchApplication',
]);

/**
 * The footprint an object of this kind takes before anything has measured it.
 *
 * Used both for a card React Flow has not rendered yet and for one that is about
 * to be authored, so a brand-new object is placed against a realistic rectangle
 * rather than a generic one — an evaluation is 650px wide and would otherwise be
 * dropped straight on top of its neighbour.
 */
export function canvasKindFootprint(kind: string): { width: number; height: number } {
  return {
    width: DEFAULT_WIDTH_BY_KIND[kind] ?? (WIDE_KINDS.has(kind) ? 455 : 260),
    height: kind === 'chat' || kind === 'frame' ? 300 : 180,
  };
}

/** The box round some of a board, px. */
export interface BoardExtent { minX: number; minY: number; maxX: number; maxY: number }

/** An object where it lies on the board: its top-left corner and size. */
export interface BoardBox { x: number; y: number; width: number; height: number }

/** The box of an object as a board is stored: `canvasData` has its corner, and its size once it was given one. */
export function storedObjectBox({ kind, canvasData }: { kind: string; canvasData?: unknown }): BoardBox {
  const data = (typeof canvasData === 'object' && canvasData !== null ? canvasData : {}) as { x?: unknown; y?: unknown; w?: unknown; h?: unknown };
  const width = Number(data.w), height = Number(data.h), usual = canvasKindFootprint(kind);
  return { x: Number(data.x ?? 0), y: Number(data.y ?? 0), width: width > 0 ? width : usual.width, height: height > 0 ? height : usual.height };
}

/** The box round all of these; null when there are none. One that lies nowhere is left out. */
export function boardExtentOf(boxes: readonly BoardBox[]): BoardExtent | null {
  let extent: BoardExtent | null = null;
  for (const { x, y, width, height } of boxes) {
    if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
    extent ??= { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity };
    extent.minX = Math.min(extent.minX, x);
    extent.minY = Math.min(extent.minY, y);
    extent.maxX = Math.max(extent.maxX, x + width);
    extent.maxY = Math.max(extent.maxY, y + height);
  }
  return extent;
}

/** A stored extent; null when the value is not one. */
export function readBoardExtent(value: unknown): BoardExtent | null {
  if (typeof value !== 'object' || value === null) return null;
  const { minX, minY, maxX, maxY } = value as Record<string, unknown>;
  const all = [minX, minY, maxX, maxY];
  return all.every((side) => typeof side === 'number' && Number.isFinite(side)) && (maxX as number) >= (minX as number) && (maxY as number) >= (minY as number)
    ? { minX, minY, maxX, maxY } as BoardExtent : null;
}
