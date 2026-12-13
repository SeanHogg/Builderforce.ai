import { GLYPH_ICONS } from './glyphIcons';
import { LINE_ICONS } from './lineIcons';

/**
 * The icon registry: ONE name → drawing table for every surface (the app, the VS Code webview, the shared brain-ui,
 * the knowledge graph view). Framework-free: a drawing is the markup inside an `<svg>`, and `/react` renders it.
 *
 * Two grids, because the product draws at two sizes: LINE icons (24px grid, one stroke) for labels and navigation,
 * GLYPH icons (16px grid, per-shape strokes) for the canvas rails and tabs. A name lives in exactly ONE of them.
 */

/**
 * Names that spell the SAME drawing as another entry. An alias is the dedupe: it never has a body of its own, so
 * two spellings can never drift apart.
 */
export const ICON_ALIASES = {
  admin: 'shield',
  growth: 'megaphone',
  'open-external': 'external-link',
  grip: 'drag-handle',
} as const satisfies Readonly<Record<string, keyof typeof LINE_ICONS>>;

export type IconName = keyof typeof LINE_ICONS | keyof typeof GLYPH_ICONS | keyof typeof ICON_ALIASES;

export interface IconDef {
  /** The markup inside the `<svg>`. */
  readonly body: string;
  readonly viewBox: string;
  /** True for a LINE icon: the `<svg>` root supplies the stroke. A glyph states its own strokes. */
  readonly line: boolean;
}

const LINE_VIEW_BOX = '0 0 24 24';
const GLYPH_VIEW_BOX = '0 0 16 16';

const has = (table: object, key: string): boolean => Object.prototype.hasOwnProperty.call(table, key);

/** The drawing for `name` (an alias resolves to its target), or null when the registry has none. */
export function iconDef(name: string): IconDef | null {
  const key = has(ICON_ALIASES, name) ? ICON_ALIASES[name as keyof typeof ICON_ALIASES] : name;
  if (has(LINE_ICONS, key)) return { body: LINE_ICONS[key as keyof typeof LINE_ICONS], viewBox: LINE_VIEW_BOX, line: true };
  if (has(GLYPH_ICONS, key)) return { body: GLYPH_ICONS[key as keyof typeof GLYPH_ICONS], viewBox: GLYPH_VIEW_BOX, line: false };
  return null;
}

/** Every name the registry resolves, aliases included. */
export const ICON_NAMES: readonly IconName[] = [
  ...Object.keys(LINE_ICONS),
  ...Object.keys(GLYPH_ICONS),
  ...Object.keys(ICON_ALIASES),
] as IconName[];
