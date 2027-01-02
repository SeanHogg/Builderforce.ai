import { describe, expect, it } from 'vitest';
import { ISLAND, fixedSites, isDryArea } from './worldGround/index';
import { DESIGN_LAYOUT, WORLD_LAYOUT_MAX, type Decoration, type WorldLayout } from './worldLayout';
import { decorInArea, decorationRect, layoutRefusal, readLayoutRefusal, type LayoutGround } from './worldLayoutRule';

const ground: LayoutGround = { sites: fixedSites(), isDry: (rect) => isDryArea(ISLAND.facts, rect), sessions: [] };
/** Open dry land, as the ground itself has it. */
const open = (() => {
  const cells = ISLAND.seats.map((cell) => ISLAND.rectOf(cell));
  return { x: cells[0]!.x + 2, z: cells[0]!.y + 2 };
})();
const SEA = { x: ISLAND.facts.bounds.x + 1, z: ISLAND.facts.bounds.y + 1 };
const lamp = (x: number, z: number): Decoration => ({ kind: 'lamp', x, z });

describe('a decoration', () => {
  it('may stand on open dry land, and nowhere in the sea or on a site', () => {
    expect(layoutRefusal(DESIGN_LAYOUT, { decor: { 'd-1': lamp(open.x, open.z) } }, ground)).toBeNull();
    expect(layoutRefusal(DESIGN_LAYOUT, { decor: { 'd-1': lamp(SEA.x, SEA.z) } }, ground)).toEqual({ reason: 'water', id: 'd-1' });
    expect(layoutRefusal(DESIGN_LAYOUT, { decor: { 'd-1': lamp(0, 0) } }, ground)).toEqual({ reason: 'taken', id: 'd-1', by: 'hq' });
  });

  it('may stand on what lies flat, and on no other thing that stands', () => {
    const on = (kind: Decoration['kind']): WorldLayout => ({ ...DESIGN_LAYOUT, decor: { 'd-0': { kind, x: open.x, z: open.z } } });
    const step = { decor: { 'd-1': lamp(open.x, open.z) } };
    expect(layoutRefusal(on('grass'), step, ground)).toBeNull();
    expect(layoutRefusal(on('water'), step, ground)).toMatchObject({ reason: 'taken', by: 'd-0' });
    expect(layoutRefusal(on('pine'), step, ground)).toMatchObject({ reason: 'taken', by: 'd-0' });
  });

  it('can always be taken away, and stops at the bound', () => {
    const decor = Object.fromEntries(Array.from({ length: WORLD_LAYOUT_MAX.decor }, (_, i) => [`d-x${i}`, lamp(-300, -300 + i)]));
    expect(layoutRefusal({ ...DESIGN_LAYOUT, decor }, { decor: { 'd-x1': null } }, ground)).toBeNull();
    expect(layoutRefusal({ ...DESIGN_LAYOUT, decor }, { decor: { 'd-1': lamp(open.x, open.z) } }, ground)).toEqual({ reason: 'full', part: 'decor' });
  });

  it('a path laid the other way covers the ground the other way', () => {
    expect(decorationRect({ kind: 'path', x: 0, z: 0 })).toEqual({ x: -0.5, y: -2, w: 1, h: 4 });
    expect(decorationRect({ kind: 'path', x: 0, z: 0, turned: true })).toEqual({ x: -2, y: -0.5, w: 4, h: 1 });
  });
});

describe('a thing', () => {
  const kiosk = { w: 3, d: 3 };

  it('regression: a town lands on no water, no site, no session and no decoration', () => {
    const make = (x: number, z: number) => ({ things: { 'town:make': { x, z, w: 17.2, d: 11.8 } } });
    const at = { x: open.x + 8, z: open.z + 6 };
    expect(layoutRefusal(DESIGN_LAYOUT, make(SEA.x, SEA.z), ground)).toMatchObject({ reason: 'water' });
    expect(layoutRefusal(DESIGN_LAYOUT, make(-44, 35), ground)).toMatchObject({ reason: 'taken', by: 'run' });
    expect(layoutRefusal(DESIGN_LAYOUT, make(at.x, at.z), { ...ground, isDry: () => true, sessions: [{ x: at.x, y: at.z, w: 6, h: 5 }] }))
      .toMatchObject({ reason: 'taken', by: 'session' });
    const layout = { ...DESIGN_LAYOUT, decor: { 'd-1': lamp(at.x, at.z) } };
    expect(layoutRefusal(layout, make(at.x, at.z), { ...ground, isDry: () => true })).toMatchObject({ reason: 'taken', by: 'd-1' });
  });

  it('moves about in the ground kept for its own kind, past the others that stand there', () => {
    const standing = [{ id: 'kiosk:k2', rect: { x: 4, y: 18, w: 3, h: 3 } }];
    const to = (x: number, z: number) => layoutRefusal(DESIGN_LAYOUT, { things: { 'kiosk:k1': { x, z, ...kiosk } } }, { ...ground, standing });
    expect(to(-5, 19)).toBeNull();
    expect(to(5, 19)).toEqual({ reason: 'taken', id: 'kiosk:k1', by: 'kiosk:k2' });
    expect(to(0, 0)).toMatchObject({ reason: 'taken', by: 'hq' });
  });

  it('a building may stand on a district, a kiosk may not', () => {
    const layout: WorldLayout = { ...DESIGN_LAYOUT, things: { 'district:a': { x: open.x + 4, z: open.z + 4, w: 10, d: 10 } } };
    const at = { x: open.x + 4, z: open.z + 4, ...kiosk }, dry = { ...ground, isDry: () => true };
    expect(layoutRefusal(layout, { things: { 'building:b': at } }, dry)).toBeNull();
    expect(layoutRefusal(layout, { things: { 'kiosk:k1': at } }, dry)).toMatchObject({ reason: 'taken', by: 'district:a' });
  });

  it('goes back to where the design has it unless something has taken that ground', () => {
    const layout: WorldLayout = { ...DESIGN_LAYOUT, things: { 'town:make': { x: 90, z: 30, w: 17.2, d: 11.8 } } };
    expect(layoutRefusal(layout, { things: { 'town:make': null } }, ground)).toBeNull();
    expect(layoutRefusal(layout, { things: { 'town:make': null } }, { ...ground, sessions: [{ x: -50, y: 8, w: 6, h: 5 }] }))
      .toEqual({ reason: 'taken', id: 'town:make', by: 'session' });
  });
});

describe('scenery', () => {
  it('is checked where its place is known, and may always be taken away', () => {
    const scenery = () => ({ x: -1, y: -1, w: 2, h: 2 });
    expect(layoutRefusal(DESIGN_LAYOUT, { scenery: { 'pine:1': { dx: 1, dz: 1 } } }, { ...ground, scenery })).toMatchObject({ reason: 'taken', by: 'hq' });
    expect(layoutRefusal(DESIGN_LAYOUT, { scenery: { 'pine:1': { dx: 1, dz: 1 } } }, ground)).toBeNull();
    expect(layoutRefusal(DESIGN_LAYOUT, { scenery: { 'pine:1': { off: true } } }, { ...ground, scenery })).toBeNull();
  });
});

describe('a refusal as it came over the wire', () => {
  it.each([
    { reason: 'water', id: 'town:make' }, { reason: 'taken', id: 'd-1', by: 'session' },
    { reason: 'full', part: 'things' }, { reason: 'full', part: 'scenery' }, { reason: 'full', part: 'decor' },
  ] as const)('regression: is read as it was sent: $reason', (refusal) => {
    expect(readLayoutRefusal(JSON.parse(JSON.stringify({ refusal })))).toEqual(refusal);
  });

  it('regression: tells of a thing that somebody changed', () => {
    expect(readLayoutRefusal({ refusal: { reason: 'changed', id: 'town:make' } })).toEqual({ reason: 'changed', id: 'town:make' });
    expect(readLayoutRefusal({ refusal: { reason: 'changed' } })).toBeNull();
  });

  it('regression: keeps only what a refusal says', () => {
    expect(readLayoutRefusal({ refusal: { reason: 'water', id: 'd-1', by: 'hq', more: 1 } })).toEqual({ reason: 'water', id: 'd-1' });
  });

  it.each([
    [undefined], [null], ['water'], [{}], [{ refusal: null }], [{ refusal: 'water' }], [{ refusal: { reason: 'water' } }], [{ refusal: { reason: 'taken', id: 'd-1' } }],
    [{ refusal: { reason: 'taken', id: 'd-1', by: 3 } }], [{ refusal: { reason: 'full', part: 'sky' } }], [{ refusal: { reason: 'moon', id: 'd-1' } }],
  ])('regression: is none when it cannot be read: %j', (details) => {
    expect(readLayoutRefusal(details)).toBeNull();
  });
});

it('what a session takes along is what stands in its area', () => {
  const layout: WorldLayout = { ...DESIGN_LAYOUT, decor: { 'd-in': lamp(5, 5), 'd-edge': lamp(10, 5), 'd-out': lamp(20, 5) } };
  expect(decorInArea(layout, { x: 0, y: 0, w: 10, h: 10 })).toEqual(['d-in']);
});
