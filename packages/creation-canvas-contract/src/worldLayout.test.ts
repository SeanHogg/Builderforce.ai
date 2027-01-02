import { describe, expect, it } from 'vitest';
import { areasOverlap } from './sessionArea';
import { fixedSites } from './worldGround/index';
import {
  DESIGN_LAYOUT, HQ_THING, WORLD_LAYOUT_MAX, inversePatch, isEmptyPatch, overfullPart, patchedLayout, readWorldLayout, readWorldLayoutPatch,
  siteOfThing, sitesAsLaid, spotRect, townSiteOn, worldThingId, worldThingKind, type WorldLayout,
} from './worldLayout';

const MAKE = { x: 70, z: 20, w: 17.2, d: 11.8 };
const layout: WorldLayout = {
  things: { 'town:make': MAKE, 'kiosk:k1': { x: 5, z: 20, w: 3, d: 3 } },
  scenery: { 'pine:12': { off: true }, 'road:make-run:0': { dx: 2, dz: 0 } },
  decor: { 'd-1': { kind: 'path', x: 60, z: 60, turned: true } },
};

describe('reading a layout', () => {
  it('reads back what was written', () => {
    expect(readWorldLayout(JSON.parse(JSON.stringify(layout)))).toEqual(layout);
  });

  it('is the design\'s own for nothing, and leaves out only what it cannot read', () => {
    for (const nothing of [undefined, null, 'x', [], {}]) expect(readWorldLayout(nothing)).toEqual(DESIGN_LAYOUT);
    const read = readWorldLayout({
      things: { 'town:make': MAKE, 'tree:1': MAKE, 'town:run': { x: 'far', z: 0, w: 1, d: 1 }, 'hq:main': { x: 0, z: 0, w: 0, d: 1 } },
      scenery: { 'pine:1': { dx: 1, dz: 1 }, 'PINE 2': { off: true } },
      decor: { 'd-1': { kind: 'castle', x: 0, z: 0 }, 'd-2': { kind: 'lamp', x: 1, z: 2, turned: 'yes' } },
    });
    expect(read).toEqual({ things: { 'town:make': MAKE }, scenery: { 'pine:1': { dx: 1, dz: 1 } }, decor: { 'd-2': { kind: 'lamp', x: 1, z: 2 } } });
  });

  it('takes a patch whole or not at all', () => {
    expect(readWorldLayoutPatch({ things: { 'town:make': null, 'hq:main': { x: 1.234, z: 2, w: 21, d: 21 } } }))
      .toEqual({ things: { 'town:make': null, 'hq:main': { x: 1.23, z: 2, w: 21, d: 21 } } });
    expect(readWorldLayoutPatch({ things: { 'town:make': MAKE }, decor: { 'd-1': { kind: 'castle', x: 0, z: 0 } } })).toBeNull();
    expect(readWorldLayoutPatch({ things: { 'tree:1': null } })).toBeNull();
    expect(readWorldLayoutPatch([])).toBeNull();
    expect(readWorldLayoutPatch({ decor: 3 })).toBeNull();
  });
});

describe('changing a layout', () => {
  it('puts a patch on it without touching the one it was', () => {
    const next = patchedLayout(layout, { things: { 'town:make': null }, decor: { 'd-2': { kind: 'pine', x: 1, z: 1 } } });
    expect(Object.keys(next.things)).toEqual(['kiosk:k1']);
    expect(Object.keys(next.decor)).toEqual(['d-1', 'd-2']);
    expect(layout.things['town:make']).toBe(MAKE);
    expect(next.scenery).toBe(layout.scenery);
  });

  it('has for every step the step back', () => {
    const patch = { things: { 'town:make': null, 'hq:main': { x: 3, z: 3, w: 21, d: 21 } }, scenery: { 'pine:12': null }, decor: { 'd-1': null } };
    expect(patchedLayout(patchedLayout(layout, patch), inversePatch(layout, patch))).toEqual(layout);
  });

  it('knows an empty step and a part that is over its bound', () => {
    expect(isEmptyPatch({ things: {} })).toBe(true);
    expect(isEmptyPatch({ things: { 'town:make': null } })).toBe(false);
    const decor = Object.fromEntries(Array.from({ length: WORLD_LAYOUT_MAX.decor + 1 }, (_, i) => [`d-${i}`, { kind: 'lamp', x: 0, z: 0 } as const]));
    expect(overfullPart(layout)).toBeNull();
    expect(overfullPart({ ...layout, decor })).toBe('decor');
  });
});

describe('the ground as people laid it', () => {
  it('names things by kind, and knows which of them are fixed ground', () => {
    expect(worldThingKind(worldThingId('building', 'dir:src/a'))).toBe('building');
    expect(worldThingKind('pine:1')).toBeNull();
    expect([siteOfThing(HQ_THING), siteOfThing('town:make'), siteOfThing('kiosk:k1')]).toEqual(['hq', 'make', null]);
  });

  it('is the design\'s own while nothing was moved', () => {
    expect(sitesAsLaid(fixedSites(), DESIGN_LAYOUT)).toBe(fixedSites());
  });

  it('regression: a moved town takes its new ground and gives the old free', () => {
    const before = fixedSites().find(({ id }) => id === 'make')!, sites = sitesAsLaid(fixedSites(), layout);
    const after = sites.find(({ id }) => id === 'make')!;
    expect(after).toMatchObject({ site: 'town', rect: { x: MAKE.x - before.rect.w / 2, y: MAKE.z - before.rect.h / 2, w: before.rect.w, h: before.rect.h } });
    expect(sites.some(({ rect }) => areasOverlap(rect, before.rect))).toBe(false);
    expect(townSiteOn(layout, 'make')).toMatchObject({ x: MAKE.x, z: MAKE.z, columns: 3 });
    expect(townSiteOn(layout, 'run').x).toBe(-41.5);
  });

  it('regression: a moved HQ takes its plaza along, and the strip behind it stays taken', () => {
    const before = fixedSites().find(({ id }) => id === 'hq')!;
    const sites = sitesAsLaid(fixedSites(), { things: { [HQ_THING]: { x: 80, z: 0, w: before.rect.w, d: before.rect.w } } });
    const hq = sites.find(({ id }) => id === 'hq')!, behind = sites.find(({ id }) => id === 'hq-behind')!;
    expect(hq.rect).toEqual({ x: 80 - before.rect.w / 2, y: -before.rect.w / 2, w: before.rect.w, h: before.rect.w });
    expect(behind.rect).toMatchObject({ x: before.rect.x, y: before.rect.y });
    expect(areasOverlap(behind.rect, { x: -1, y: -1, w: 2, h: 2 })).toBe(false);
  });

  it('a moved kiosk takes ground of its own', () => {
    expect(sitesAsLaid(fixedSites(), layout).find(({ id }) => id === 'kiosk:k1')).toMatchObject({ site: 'kiosks', rect: spotRect({ x: 5, z: 20, w: 3, d: 3 }) });
  });
});
