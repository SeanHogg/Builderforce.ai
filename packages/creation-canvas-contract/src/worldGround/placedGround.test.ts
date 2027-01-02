import { describe, expect, it } from 'vitest';
import { areasOverlap, type SessionAreaRect } from '../sessionArea';
import { sitesAsLaid } from '../worldLayout';
import { refusalOn, type FixedSite, type GroundFacts } from './groundRule';
import { ISLAND, fixedSites } from './index';
import { MOVED_TOWN_CASE } from './movedTownCase';
import { GroundGrid } from './openGround';
import { olderFirst, standPlaced, type PlacedOnGround } from './placedGround';

/** A small island of its own with one town in the middle. */
const TOWN: FixedSite = { id: 'town', name: 'Town', site: 'town', rect: { x: -20, y: -20, w: 40, h: 40 } };
const FACTS: GroundFacts = { bounds: { x: -100, y: -100, w: 200, h: 200 }, isDryLand: () => true, sites: [TOWN] };
const GRID = new GroundGrid(FACTS);
const at = (x: number, y: number, w = 14, h = 10): SessionAreaRect => ({ x, y, w, h });
const one = (id: string, createdAt: string, area: SessionAreaRect, onDevice?: boolean): PlacedOnGround<SessionAreaRect> => ({ id, createdAt, area, onDevice });
/** Its west edge is under the town. */
const UNDER = at(17, 0);

describe('which of two sessions comes first', () => {
  it('is the older one, and of two of the same moment always the same one', () => {
    const rows = [{ id: 'b', createdAt: '2' }, { id: 'a', createdAt: '2' }, { id: 'c', createdAt: '1' }];
    expect(rows.sort(olderFirst).map(({ id }) => id)).toEqual(['c', 'a', 'b']);
    expect(olderFirst(rows[0]!, rows[0]!)).toBe(0);
  });
});

describe('where placed sessions stand', () => {
  it('on their stored area while that ground is open, the same one', () => {
    const area = at(40, 0);
    expect(standPlaced(GRID, [one('a', '1', area)], [TOWN]).get('a')).toBe(area);
  });

  it('regression: on closed ground beside it, as large as it was, and the stored area is not changed', () => {
    const area = Object.freeze({ ...UNDER, hue: 20 }), shown = standPlaced(GRID, [{ id: 'a', createdAt: '1', area }], [TOWN]).get('a')!;
    expect(shown).toMatchObject({ w: 14, h: 10, hue: 20 });
    expect(refusalOn(FACTS, shown, [TOWN])).toBeNull();
  });

  it('regression: the older one chooses first, whatever order they come in, and one only this device has chooses last', () => {
    const rows = [one('young', '2', UNDER), one('draft', '0', UNDER, true), one('old', '1', UNDER)];
    const laid = standPlaced(GRID, rows, [TOWN]), alone = standPlaced(GRID, [rows[2]!], [TOWN]);
    expect(laid.get('old')).toEqual(alone.get('old'));
    expect(laid.get('young')).toEqual(standPlaced(GRID, [rows[0]!, rows[2]!], [TOWN]).get('young'));
    expect(standPlaced(GRID, [...rows].reverse(), [TOWN])).toEqual(laid);
    const areas = [...laid.values()];
    expect(areas).toHaveLength(3);
    areas.forEach((area, i) => { for (const other of areas.slice(i + 1)) expect(areasOverlap(area, other)).toBe(false); });
  });

  it('regression: one that is moved aside goes on no ground a session stands on that is not in the list', () => {
    const free = standPlaced(GRID, [one('a', '1', UNDER)], [TOWN]).get('a')!;
    const shown = standPlaced(GRID, [one('a', '1', UNDER)], [TOWN], [free]).get('a')!;
    expect(areasOverlap(shown, free)).toBe(false);
  });

  it('regression: telling the ground of some of them apart leaves the others where they are', () => {
    const rows = [one('a', '1', UNDER), one('b', '2', UNDER), one('c', '3', UNDER)], all = standPlaced(GRID, rows, [TOWN]);
    for (const hidden of ['a', 'b', 'c']) {
      const known = standPlaced(GRID, rows.filter(({ id }) => id !== hidden), [TOWN], [all.get(hidden)!]);
      for (const [id, area] of known) expect(area).toEqual(all.get(id));
    }
  });

  it('regression: a draft changes no place of the workspace\'s sessions, wherever it stands', () => {
    const rows = [one('b', '2', UNDER), one('open', '3', at(50, 40)), one('a', '1', UNDER)], alone = standPlaced(GRID, rows, [TOWN]);
    // On open ground, and the very ground the first of them is shown on.
    const draft = one('draft', '0', alone.get('a')!, true), all = standPlaced(GRID, [draft, ...rows], [TOWN]);
    for (const { id } of rows) expect(all.get(id)).toEqual(alone.get(id));
    const shown = all.get('draft')!;
    expect(shown).toMatchObject({ w: 14, h: 10 });
    for (const { id } of rows) expect(areasOverlap(shown, all.get(id)!)).toBe(false);
  });

  it('regression: a draft makes room for a session that stands where it is stored, in the list or not, and else stays', () => {
    const area = at(50, 0), draft = one('draft', '0', at(54, 4), true);
    const listed = standPlaced(GRID, [draft, one('a', '1', area)], [TOWN]);
    expect(listed.get('a')).toBe(area);
    expect(areasOverlap(listed.get('draft')!, area)).toBe(false);
    expect(areasOverlap(standPlaced(GRID, [draft], [TOWN], [area]).get('draft')!, area)).toBe(false);
    expect(standPlaced(GRID, [draft, one('a', '1', at(-60, 0))], [TOWN]).get('draft')).toBe(draft.area);
  });

  it('one that finds no ground is not in the answer', () => {
    expect(standPlaced(GRID, [one('a', '1', UNDER)], [TOWN], [FACTS.bounds]).has('a')).toBe(false);
  });
});

describe('the case the World and the API are both held to', () => {
  const { layout, shut, next, shown, freeStrip, onShown } = MOVED_TOWN_CASE, sites = sitesAsLaid(fixedSites(), layout);

  it('is what it says it is', () => {
    expect(refusalOn(ISLAND.facts, shut, sites)).toMatchObject({ reason: 'taken', by: { id: 'make' } });
    for (const open of [next, shown, freeStrip, onShown]) expect(refusalOn(ISLAND.facts, open, sites)).toBeNull();
    expect([areasOverlap(freeStrip, shut), areasOverlap(freeStrip, shown), areasOverlap(freeStrip, next)]).toEqual([true, false, false]);
    expect([areasOverlap(onShown, shown), areasOverlap(onShown, shut), areasOverlap(onShown, next)]).toEqual([true, false, false]);
  });
});
