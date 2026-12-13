/*
 * No `'use client'` here on purpose. Imported only by components that already declare
 * the boundary, so a directive would mark a second entry point that does not exist.
 */
import { Icon, type IconName } from '@builderforce/design-system/react';
import type { CanvasSurfaceId } from '@/lib/canvasSurfaces';

/**
 * The glyph for a surface — ONE map, for every surface, read by everything that draws one.
 *
 * The drawings live in the design system's icon registry (`GLYPH_ICONS`); this is only the surface id → icon NAME table.
 *
 * ── WHY THIS MOVED OUT OF THE SWITCHER ──────────────────────────────────────
 * The switcher owned a private map keyed by surface id, and it covered the three BOARD
 * surfaces because that is all a rail offers. Then a second consumer appeared:
 * `CanvasObjectSurfaceButton`, which opens an OBJECT surface from the object panel header —
 * a row of 25×25 icon slots. Having no glyph for `page`, `play`, `site` or `timeline`, it
 * rendered its LABEL instead, and "Open the site" in a 25px box overflowed across the
 * panel title, the close button and the tab strip beneath it. A worded control in an icon
 * slot is not a styling accident; it is what happens when the icon table only covers half
 * the registry and the other half has to improvise.
 *
 * "Complete" has to be MAINTAINED, and it had already stopped being true: `world` and
 * `facilitate` reached the registry without glyphs and had been drawing their own initial
 * in a 25px slot ever since — the exact symptom the paragraph above describes, back again
 * the moment nobody checked. Both have glyphs now, alongside `room`.
 *
 * ── WHY THE FALLBACK STAYS ──────────────────────────────────────────────────
 * A surface added to the registry without a glyph must degrade, not throw: the lookup
 * used to be read straight into `<Glyph />`, so following the registry's own documented
 * steps crashed the session bar. It now draws the first letter of the surface's name,
 * which is legible, pressable and obviously unfinished — the three things a crash is not.
 */
const SURFACE_ICON: Partial<Record<CanvasSurfaceId, IconName>> = {
  chat: 'chat-surface',
  graph: 'graph-surface',
  ideas: 'ideas-surface',
  knowledge: 'knowledge-surface',
  scene3d: 'three-d',
  model3d: 'three-d',
  app: 'app-surface',
  operate: 'operate-surface',
  insights: 'insights-surface',
  sessions: 'sessions-surface',
  launch: 'launch-surface',
  room: 'room-surface',
  calendar: 'calendar-surface',
  form: 'form-surface',
  page: 'page-surface',
  play: 'play-surface',
  site: 'site-surface',
  timeline: 'timeline-surface',
  world: 'world-surface',
  facilitate: 'facilitate-surface',
};

/**
 * The glyph for this surface, or its initial when the registry has grown past this map.
 *
 * `label` is the surface's translated name, so the fallback reads as an abbreviation of
 * the thing it stands for rather than as the raw id.
 */
export function canvasSurfaceGlyph(id: CanvasSurfaceId, label: string): React.JSX.Element {
  const name = SURFACE_ICON[id];
  return name ? <Icon name={name} size={null} className={undefined} /> : <span aria-hidden>{label.slice(0, 1)}</span>;
}
