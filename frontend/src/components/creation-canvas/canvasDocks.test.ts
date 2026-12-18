import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { LOCALES } from '../../i18n/config';
import { describe, expect, it, vi } from 'vitest';
import { CANVAS_DOCK_IDS } from '@builderforce/knowledge-graph-view';
import { CANVAS_DOCKS, CANVAS_DOCK_DEFS, canvasDocksIn, openCanvasDock } from './canvasDocks';

describe('canvasDocks: the one frontend table of the connector docks', () => {
  it('covers exactly the shared dock list, in its order', () => {
    expect(Object.keys(CANVAS_DOCK_DEFS).sort()).toEqual([...CANVAS_DOCK_IDS].sort());
    expect(CANVAS_DOCKS.map((dock) => dock.id)).toEqual([...CANVAS_DOCK_IDS]);
  });

  it.each(LOCALES)('resolves every dock title in the %s catalog', locale => {
    const catalog = JSON.parse(readFileSync(resolve(__dirname, '../../i18n/messages', locale + '.json'), 'utf8'));
    for (const dock of CANVAS_DOCKS) expect(catalog).toHaveProperty(dock.titleKey, expect.any(String));
  });

  it('gates exactly the connected-account docks: miro, social and ads', () => {
    expect(CANVAS_DOCKS.filter((dock) => dock.needsAccount).map((dock) => dock.id).sort()).toEqual(['ads', 'miro', 'social']);
    // The menu's connected-sources group is that same set.
    expect(canvasDocksIn('connected').map((dock) => dock.id).sort()).toEqual(['ads', 'miro', 'social']);
  });

  it('keeps the catalog keys the docks were named with', () => {
    expect(Object.fromEntries(CANVAS_DOCKS.map((dock) => [dock.id, dock.titleKey]))).toEqual({
      files: 'creationCanvas.files.title',
      outline: 'creationCanvas.canvasOutline',
      environments: 'environments.title',
      miro: 'creationCanvas.miro.title',
      social: 'creationCanvas.social.title',
      ads: 'canvas.ads.title',
    });
  });

  it('places every dock in exactly one menu group', () => {
    const grouped = [...canvasDocksIn('view'), ...canvasDocksIn('create'), ...canvasDocksIn('connected')].map((dock) => dock.id);
    expect(grouped.sort()).toEqual([...CANVAS_DOCK_IDS].sort());
    expect(canvasDocksIn('view').map((dock) => dock.id)).toEqual(['files', 'outline']);
    expect(canvasDocksIn('create').map((dock) => dock.id)).toEqual(['environments']);
  });

  it('openCanvasDock asks the account gate only for a connected-account dock, and opens only when allowed', () => {
    const open = vi.fn();
    const refuse = vi.fn(() => false);
    expect(openCanvasDock('files', 'Files', refuse, open)).toBe(true);
    expect(refuse).not.toHaveBeenCalled();
    expect(open).toHaveBeenLastCalledWith('files');

    open.mockClear();
    expect(openCanvasDock('miro', 'Miro', refuse, open)).toBe(false);
    expect(refuse).toHaveBeenCalledWith('Miro');
    expect(open).not.toHaveBeenCalled();

    const allow = vi.fn(() => true);
    expect(openCanvasDock('ads', 'Paid media', allow, open)).toBe(true);
    expect(allow).toHaveBeenCalledWith('Paid media');
    expect(open).toHaveBeenLastCalledWith('ads');
  });
});
