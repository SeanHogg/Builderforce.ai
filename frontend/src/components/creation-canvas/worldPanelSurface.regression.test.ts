import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

/*
 * regression: the Site object in the World's object panel was squeezed into a ~250px column at the panel's left with the
 * rest empty, and its live preview shrunk to a thumbnail. Each surface root (`.objectSurface`, `.insightsSurface`,
 * `.ideasSurface`, `.placeSurface`, `.chatSurface`) is drawn to cover the STAGE: `position:absolute` with its right/left
 * insets at the Brain dock's width (`--brain-dock-right/left`) and its block padding at the top chrome and composer bands.
 * Laid in the panel's body (`.aw-obody`, position:relative), a right-docked Brain pulled its right edge in by the dock's
 * width. In the panel the surface sits in `.panelBody` (`useSurfacePanelView`), which makes it fill the body edge to edge,
 * and the panel's own header carries its title and the X.
 */

const strip = (css: string) => css.replace(/\/\*[\s\S]*?\*\//g, '');
const PANEL_CSS = strip(readFileSync(resolve(__dirname, 'styles/worldPanel.module.css'), 'utf8'));
const OBJECT_SURFACE = readFileSync(resolve(__dirname, 'CanvasObjectSurface.tsx'), 'utf8');

/** The body of the rule whose selector list contains `selector`. */
function ruleFor(css: string, selector: string): string {
  const at = css.indexOf(selector);
  if (at < 0) throw new Error(`no \`${selector}\` rule`);
  const open = css.indexOf('{', at);
  return css.slice(open + 1, css.indexOf('}', open)).replace(/\s+/g, '');
}

describe('regression: a surface in the World object panel fills the panel body', () => {
  it('regression: the panel-body wrapper fills the body, and the surface in it drops the stage offsets', () => {
    expect(ruleFor(PANEL_CSS, '.panelBody {')).toContain('inset:0');
    const surface = ruleFor(PANEL_CSS, '.panelBody.panelBody > *');
    expect(surface).toContain('position:absolute');
    expect(surface).toContain('inset:0');
    expect(surface).toContain('padding-block:0');
  });

  it('regression: the conversation fills the panel body too (its reading column is the full width)', () => {
    expect(ruleFor(PANEL_CSS, '.panelBody {')).toContain('--chat-surface-width:100%');
  });

  it('regression: the object header stands its own title and "Back to the board" down in the panel (the panel header has them)', () => {
    expect(ruleFor(PANEL_CSS, '.panelBody [data-surface-chrome]')).toContain('display:none');
    expect(ruleFor(PANEL_CSS, '.panelBody.panelBody [data-surface-head]')).toContain('padding:8px12px');
    // The marks are on the surface's own mark, title and exit, and on its header.
    expect(OBJECT_SURFACE.match(/data-surface-chrome=""/g)).toHaveLength(3);
    expect(OBJECT_SURFACE).toContain('data-surface-head=""');
  });
});
