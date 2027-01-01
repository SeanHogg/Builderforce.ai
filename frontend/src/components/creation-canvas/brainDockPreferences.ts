/**
 * Brain dock preferences — where the ONE Brain chat lives and how much it shows.
 *
 * That chat is DOCKED, always: a full-height panel on the left or the right edge, dragged
 * to any width between MIN and MAX, which the stage makes room for. The conversation is
 * never drawn inside a card or over the World, so there is one transcript in one place.
 *
 * The prompt is deliberately NOT part of this. It stays in the centre of the page,
 * bottom-aligned, because that is where every chat product people already use puts
 * it — moving it into the side panel is what made the Canvas feel unfamiliar.
 *
 * Every choice is stored here and reported as an activity signal so the product
 * default can be set from what people actually pick rather than from a guess.
 */

export type BrainDockSide = 'left' | 'right';
export type BrainDockSize = 'slim' | 'expanded';

export interface BrainDockPreferences {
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
 * The width the board gives up: the dock's while it is open, nothing while it is closed.
 *
 * A full-screen surface reserves it too. The panel is the same full-height column there
 * as it is on the board, so the surface owes it the same clearance — see `BrainDock`.
 */
export function brainDockReservedWidth(preferences: BrainDockPreferences): number {
  return preferences.open ? brainDockWidth(preferences) : 0;
}

export function sanitizeBrainDockPreferences(value: unknown): BrainDockPreferences {
  const record = value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {};
  // A stored `mode` ('inline', 'floating', 'docked') is a retired choice: it is dropped here and gone
  // with the next write, and the person's side, size, width and open state are kept.
  return {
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
