/**
 * Brain dock preferences — where the ONE Brain chat lives and how much it shows.
 *
 * The Canvas used to present three separate Brain surfaces (the Object transcript,
 * the details panel transcript, and the floating prompt). Users could not tell how
 * they related, so the conversation is consolidated into a single Brain surface.
 *
 * That surface has TWO placements:
 *   - inline: the conversation renders INSIDE the Brain Object on the graph
 *   - docked left / docked right: a full-height edge panel the board makes room for
 * A docked surface is dragged to any width between MIN and MAX; an inline one is
 * sized by dragging the Object itself, like every other Object on the board.
 *
 * There is deliberately no "small card floating over the canvas" placement any more.
 * A floating card and the Brain Object were two live transcripts of the same
 * conversation sitting on the same board, and nobody could tell which one they were
 * talking to — the exact confusion this consolidation exists to remove. Small now
 * means "in the graph", where Brain's connections already are.
 *
 * The prompt is deliberately NOT part of this. It stays in the centre of the page,
 * bottom-aligned, because that is where every chat product people already use puts
 * it — moving it into the side panel is what made the Canvas feel unfamiliar.
 *
 * Every choice is stored here and reported as an activity signal so the product
 * default can be set from what people actually pick rather than from a guess.
 */

export type BrainDockSide = 'left' | 'right';
export type BrainDockMode = 'docked' | 'inline';
export type BrainDockSize = 'slim' | 'expanded';

export interface BrainDockPreferences {
  /** Inline renders in the Brain Object; docked claims an edge and reserves width. */
  mode: BrainDockMode;
  side: BrainDockSide;
  size: BrainDockSize;
  /** Width the user dragged to, in px. Null keeps the size preset. */
  width: number | null;
  // "Show execution steps" is NOT a dock preference: it is the person's ONE account-wide choice
  // (`useExecutionStepsPreference`), read by every Brain surface. A key stored by
  // the retired canvas-only toggle is dropped on read and gone with the next write.
  open: boolean;
}

export const BRAIN_DOCK_STORAGE_KEY = 'builderforce:create:brain-dock';
/** Announced in THIS tab after a write (`storage` only reaches other tabs), so a
 *  surface that docks opposite the Brain follows a move without a remount. */
export const BRAIN_DOCK_CHANGED_EVENT = 'builderforce:brain-dock-changed';

export const DEFAULT_BRAIN_DOCK_PREFERENCES: BrainDockPreferences = {
  mode: 'docked',
  // LEFT: the workspace reads Brain on the left, the stage on the right (the one shell both the
  // canvas and Studio draw). A person's SAVED side always wins — only a stored choice with no
  // side, or nothing stored, lands here.
  side: 'left',
  size: 'slim',
  width: null,
  open: true,
};

/** Preset widths, per size. A drag overrides these; the preset restores them. */
export const BRAIN_DOCK_WIDTH: Record<BrainDockSize, number> = { slim: 330, expanded: 520 };
export const BRAIN_DOCK_MIN_WIDTH = 260;
export const BRAIN_DOCK_MAX_WIDTH = 760;

export function clampBrainDockWidth(width: number): number {
  if (!Number.isFinite(width)) return BRAIN_DOCK_WIDTH.slim;
  return Math.round(Math.min(BRAIN_DOCK_MAX_WIDTH, Math.max(BRAIN_DOCK_MIN_WIDTH, width)));
}

/** The width the surface renders at, whether it came from a preset or a drag. */
export function brainDockWidth(preferences: Pick<BrainDockPreferences, 'size' | 'width'>): number {
  return clampBrainDockWidth(preferences.width ?? BRAIN_DOCK_WIDTH[preferences.size]);
}

/**
 * The width the board gives up. An inline Brain is an Object on the canvas and a
 * closed one is not there at all, so only a docked Brain pushes the board in.
 *
 * A full-screen surface reserves it too. The panel is the same full-height column there
 * as it is on the board, so the surface owes it the same clearance — see `BrainDock`.
 */
export function brainDockReservedWidth(preferences: BrainDockPreferences): number {
  return preferences.open && preferences.mode === 'docked' ? brainDockWidth(preferences) : 0;
}

export function sanitizeBrainDockPreferences(value: unknown): BrainDockPreferences {
  const record = value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {};
  return {
    // 'floating' is the retired overlay placement. Anyone who had chosen it wanted a
    // small Brain on the board, which is now the Brain Object itself — migrate them
    // to inline rather than silently snapping them back to a full edge panel.
    mode: record.mode === 'inline' || record.mode === 'floating' ? 'inline' : 'docked',
    side: record.side === 'right' ? 'right' : 'left',
    size: record.size === 'expanded' ? 'expanded' : 'slim',
    width: typeof record.width === 'number' && Number.isFinite(record.width) ? clampBrainDockWidth(record.width) : null,
    open: record.open !== false,
  };
}

export function readBrainDockPreferences(): BrainDockPreferences {
  if (typeof window === 'undefined') return DEFAULT_BRAIN_DOCK_PREFERENCES;
  try {
    const raw = window.localStorage.getItem(BRAIN_DOCK_STORAGE_KEY);
    return raw ? sanitizeBrainDockPreferences(JSON.parse(raw)) : DEFAULT_BRAIN_DOCK_PREFERENCES;
  } catch {
    return DEFAULT_BRAIN_DOCK_PREFERENCES;
  }
}

export function writeBrainDockPreferences(preferences: BrainDockPreferences): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(BRAIN_DOCK_STORAGE_KEY, JSON.stringify(preferences));
  } catch { /* storage can be unavailable in hardened contexts */ }
  window.dispatchEvent(new Event(BRAIN_DOCK_CHANGED_EVENT));
}
