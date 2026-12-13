import { describe, expect, it } from 'vitest';
import { GLYPH_ICONS, ICON_ALIASES, ICON_NAMES, LEGACY_ICON, LINE_ICONS, iconDef, iconName } from './index';

/** Every name a per-feature icon module used to export, by registry name. Deleting a module must not lose a glyph. */
const FORMER_NAMES: Readonly<Record<string, readonly string[]>> = {
  'ui/Icon.tsx': ['activity', 'admin', 'archive', 'board', 'brain', 'check', 'close', 'code', 'copy', 'density-expanded', 'drag-handle', 'external-link', 'growth', 'maximize', 'more-horizontal', 'play', 'plus', 'refresh', 'search', 'settings', 'stop', 'warning', 'workspace', 'cursor', 'database', 'eye', 'tablet'],
  'agents/lucideIcons.tsx': ['hash', 'users', 'globe', 'bot', 'zap', 'message-circle', 'sticky-note', 'check-square', 'list-todo', 'pen-tool', 'bed', 'monitor-smartphone', 'mic', 'clock', 'webhook', 'cloud-sun', 'image', 'search', 'eye', 'camera', 'mail', 'monitor', 'shopping-cart', 'printer', 'heart', 'utensils-crossed', 'brain'],
  'canvas/commands/railIcons.tsx': ['minimap', 'clean-layout', 'three-d', 'chat-surface', 'graph-surface', 'app-surface', 'depth', 'marquee-select', 'layer-guides', 'drop-to-layers', 'zoom-in', 'zoom-out', 'reset-view', 'fit-view', 'fullscreen', 'exit-fullscreen', 'canvas-files', 'canvas-drive', 'canvas-miro', 'canvas-social', 'canvas-ads'],
  'canvas/commands/sessionIcons.tsx': ['undo', 'redo', 'walkthrough', 'outcome-metrics', 'diagnostics', 'start-call', 'standup', 'record-talktrack', 'more-horizontal', 'share-canvas', 'prove-idea', 'draw', 'present', 'publish-canvas', 'run', 'collapse-bar', 'expand-bar', 'chevron-down', 'add-object', 'chevron-left'],
  'canvas/commands/readingIcons.tsx': ['preview-reading', 'code', 'console-reading', 'viewport-desktop', 'viewport-tablet', 'viewport-mobile', 'accessible-outline'],
  'creation-canvas/canvasSurfaceIcons.tsx': ['ideas-surface', 'knowledge-surface', 'operate-surface', 'launch-surface', 'insights-surface', 'sessions-surface', 'calendar-surface', 'form-surface', 'page-surface', 'play-surface', 'site-surface', 'timeline-surface', 'room-surface', 'world-surface', 'facilitate-surface'],
  'brain-ui/composer/ComposerIcons.tsx': ['plus', 'mic-filled', 'arrow-up', 'queue', 'stop'],
  'kgv/delta/DeltaActionIcons.tsx': ['resolve', 'copy', 'open-details', 'chevron-right'],
  'stage section 4.8': ['enter', 'code', 'follow', 'pause', 'run', 'stop', 'review', 'who-changed', 'open-external', 'fullscreen', 'close', 'zoom-in', 'zoom-out', 'reset-view', 'compass', 'help', 'grip', 'move', 'rotate'],
};

describe('icon registry', () => {
  it('resolves every name a retired per-feature icon module exported', () => {
    for (const [module, names] of Object.entries(FORMER_NAMES)) {
      for (const name of names) expect(iconDef(name), `${module}: ${name}`).not.toBeNull();
    }
  });

  it('has no duplicate names across the line set, the glyph set and the aliases', () => {
    expect(new Set(ICON_NAMES).size).toBe(ICON_NAMES.length);
  });

  it('keeps one drawing per glyph: no two entries share a body', () => {
    const seen = new Map<string, string>();
    for (const [name, body] of [...Object.entries(LINE_ICONS), ...Object.entries(GLYPH_ICONS)]) {
      expect(seen.get(body), `${name} duplicates ${seen.get(body)}`).toBeUndefined();
      seen.set(body, name);
    }
  });

  it('resolves an alias to its target drawing, with no body of its own', () => {
    for (const [alias, target] of Object.entries(ICON_ALIASES)) {
      expect(iconDef(alias)).toEqual(iconDef(target));
      expect(alias in LINE_ICONS).toBe(false);
    }
  });

  it('puts line icons on the 24 grid and glyphs on the 16 grid', () => {
    expect(iconDef('home')).toMatchObject({ viewBox: '0 0 24 24', line: true });
    expect(iconDef('minimap')).toMatchObject({ viewBox: '0 0 16 16', line: false });
  });

  it('returns null for a name it does not have, and never matches a prototype property', () => {
    expect(iconDef('not-an-icon')).toBeNull();
    expect(iconDef('constructor')).toBeNull();
  });

  it('writes every body as plain SVG markup: no JSX attributes, no braces', () => {
    for (const [name, body] of [...Object.entries(LINE_ICONS), ...Object.entries(GLYPH_ICONS)]) {
      expect(body, name).not.toMatch(/[a-z]+(Width|Linecap|Linejoin|Dasharray)=|className|[{}]/);
    }
  });

  it('keeps the legacy emoji translation: every target exists, and unknown values fall back to apps', () => {
    for (const target of Object.values(LEGACY_ICON)) expect(iconDef(target), target).not.toBeNull();
    expect(iconName('🏠')).toBe('home');
    expect(iconName('✉')).toBe('mail');
    expect(iconName('🪄')).toBe('apps');
    expect(iconName('minimap')).toBe('minimap');
  });
});
