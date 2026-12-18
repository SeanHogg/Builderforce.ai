import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

/*
 * regression: a connector dock opened in the World's object panel showed two headers. The dock's own `<aside>` kept its
 * header (title and ×) under the panel's header, which already has the title and the X, and kept its floating-panel frame
 * (border, radius, shadow from `.filesPanel` / `.canvasOutline` / `.drivePanel`). The dock header's title and close are now
 * `data-surface-chrome`, which `.panelBody [data-surface-chrome]` hides in the panel (they stay beside the flat board), and
 * `.dockBody > aside` drops the frame.
 *
 * regression: the six docks were spelled out twice (BoardAgentWorld and CanvasBoardMenuBody: titles and the account gate).
 * Both now read the one table, `canvasDocks.ts`.
 */

const strip = (css: string) => css.replace(/\/\*[\s\S]*?\*\//g, '');
const PANEL_CSS = strip(readFileSync(resolve(__dirname, 'styles/worldPanel.module.css'), 'utf8'));
const read = (file: string) => readFileSync(resolve(__dirname, file), 'utf8');

/** The body of the rule whose selector list contains `selector`. */
function ruleFor(css: string, selector: string): string {
  const at = css.indexOf(selector);
  if (at < 0) throw new Error(`no \`${selector}\` rule`);
  const open = css.indexOf('{', at);
  return css.slice(open + 1, css.indexOf('}', open)).replace(/\s+/g, '');
}

/** The docks whose own panel is an `<aside>` with a title-and-× header. */
const ASIDE_DOCKS = ['CanvasFilesPanel.tsx', 'CanvasOutlinePanel.tsx', 'CanvasMiroPanel.tsx', 'CanvasSocialPanel.tsx', 'CanvasAdsPanel.tsx'];

/** The first `<header>…</header>` of a dock's source. */
function headerOf(source: string): string {
  const start = source.indexOf('<header>');
  if (start < 0) throw new Error('no <header>');
  return source.slice(start, source.indexOf('</header>', start));
}

describe('regression: a dock in the World object panel shows one header', () => {
  it('regression: the dock aside in the panel drops its floating frame', () => {
    const rule = ruleFor(PANEL_CSS, '.panelBody.dockBody > aside {');
    const declarations = Object.fromEntries(rule.split(';').filter(Boolean).map(entry => entry.split(':')));
    expect(declarations).toMatchObject({ border: '0', 'border-radius': '0', 'box-shadow': 'none' });
    // The panel's own header has the title and X, so the marked chrome stands down.
    expect(ruleFor(PANEL_CSS, '.panelBody [data-surface-chrome]')).toContain('display:none');
  });

  it.each(ASIDE_DOCKS)('regression: %s marks its header title and close as surface chrome', (file) => {
    const header = headerOf(read(file));
    expect(header).toMatch(/<strong data-surface-chrome="">/);
    const close = header.match(/<button[^>]*>×<\/button>/);
    expect(close?.[0]).toContain('data-surface-chrome=""');
    // Exactly the title and the close: other header controls (the file count) stay visible.
    expect(header.match(/data-surface-chrome=""/g)).toHaveLength(2);
  });
});

describe('regression: the docks are listed once', () => {
  it.each(['stage/BoardAgentWorld.tsx', 'CanvasBoardMenuBody.tsx'])('regression: %s reads the dock table and spells out no dock title or gate', (file) => {
    const source = read(file);
    expect(source).toMatch(/from '\.\.?\/canvasDocks'/);
    for (const title of ["'files.title'", "'miro.title'", "'social.title'", "useTranslations('canvas.ads')", "useTranslations('environments')"]) {
      expect(source).not.toContain(title);
    }
    expect(source).not.toMatch(/toggle\('(files|outline|environments|miro|social|ads)'\)/);
  });
});
