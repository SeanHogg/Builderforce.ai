import { describe, expect, it } from 'vitest';
import { areasOverlap, type SessionAreaRect } from '../sessionArea';
import { isDryArea, readAreaGroundRefusal, refusalOn, type GroundFacts } from './groundRule';
import { ISLAND } from './index';
import { fixedSites } from './islandGround';
import { AISLE, FIRST_SPOT, GroundGrid, OpenGround, nearestSpotOn, wholeCells } from './openGround';
import { TOWN_IDS } from './townSites';

/** A small island of its own: a lake in one corner and one town. */
const TOWN = { id: 'town', name: 'Town', site: 'town' as const, rect: { x: -20, y: -20, w: 40, h: 40 } };
const FACTS: GroundFacts = { bounds: { x: -100, y: -100, w: 200, h: 200 }, isDryLand: (x, z) => !(x > 60 && z > 60), sites: [TOWN] };
const GRID = new GroundGrid(FACTS);
const at = (x: number, y: number, w = 14, h = 10): SessionAreaRect => ({ x, y, w, h });
const other = { id: 's', name: 'Budget', rect: at(30, 0) };

describe('may an area stand here', () => {
  it('says the edge, the water, or what is in the way', () => {
    expect(refusalOn(FACTS, at(60, 0), [TOWN, other])).toBeNull();
    expect(refusalOn(FACTS, at(95, 0), [])).toEqual({ reason: 'edge' });
    expect(refusalOn(FACTS, at(70, 70), [])).toEqual({ reason: 'water' });
    expect(refusalOn(FACTS, at(0, 0), [TOWN, other])).toEqual({ reason: 'taken', by: TOWN });
    expect(refusalOn(FACTS, at(35, 5), [TOWN, other])).toEqual({ reason: 'taken', by: other });
  });

  it('is read back from an answer as it was given; anything else is none', () => {
    for (const refusal of [{ reason: 'water' }, { reason: 'edge' }, { reason: 'site', id: 'make', site: 'town' }]) expect(readAreaGroundRefusal(refusal)).toEqual(refusal);
    for (const value of [null, 'water', {}, { reason: 'site' }, { reason: 'site', id: 'make', site: 'castle' }, { blocking: null }]) expect(readAreaGroundRefusal(value)).toBeNull();
  });
});

describe('the island', () => {
  it.each(['make', 'hq', 'kiosks', 'city-west', 'city-east', 'city-north'])('regression: the ground of %s is never open', (id) => {
    const { rect, site } = fixedSites().find((one) => one.id === id)!;
    expect(refusalOn(ISLAND.facts, at(rect.x, rect.y, 6, 5), fixedSites())).toMatchObject({ reason: 'taken', by: { id, site } });
  });

  it('every seat is open ground for a new session with its aisle', () => {
    expect(ISLAND.seats.length).toBeGreaterThan(10);
    for (const cell of ISLAND.seats) {
      const { x, y } = ISLAND.rectOf(cell);
      expect(refusalOn(ISLAND.facts, at(x + AISLE / 2, y + AISLE / 2), fixedSites())).toBeNull();
    }
  });
});

describe('the design\'s map', () => {
  const rectOf = (id: string) => fixedSites().find((one) => one.id === id)!.rect;

  it('regression: every town and all else that is fixed stands dry and apart from the others', () => {
    const sites = fixedSites();
    for (const { id, rect } of sites) expect(isDryArea(ISLAND.facts, rect), id).toBe(true);
    expect(sites.flatMap((a, i) => sites.slice(i + 1).filter((b) => areasOverlap(a.rect, b.rect)).map((b) => `${a.id} / ${b.id}`))).toEqual([]);
  });

  it('regression: the towns stand close round the city, within the view the World opens on', () => {
    for (const id of TOWN_IDS) {
      const { x, y, w, h } = rectOf(id);
      expect(x, id).toBeGreaterThan(-56);
      expect(x + w, id).toBeLessThan(56);
      expect(y + h, id).toBeLessThan(60);
    }
  });

  it('regression: sessions nobody placed have their first seats in the meadow between the towns', () => {
    const [meadow, beyond] = ISLAND.seatRings;
    expect(meadow!.length).toBeGreaterThan(2);
    expect([...meadow!, ...beyond!]).toEqual(ISLAND.seats);
    const run = rectOf('run'), measure = rectOf('measure'), seat = wholeCells(14, 10);
    for (const cell of meadow!) {
      const { x, y } = ISLAND.rectOf(cell);
      expect(x).toBeGreaterThan(run.x + run.w);
      expect(x + seat.w).toBeLessThan(measure.x);
      expect(y).toBeGreaterThan(rectOf('kiosks').y + rectOf('kiosks').h);
    }
    // Once the meadow is full they go on beyond it.
    const open = new OpenGround(ISLAND, [...fixedSites().map(({ rect }) => rect), ...meadow!.map((cell) => ({ ...ISLAND.rectOf(cell), w: 16, h: 12 }))]);
    const next = open.seat(5, seat.w, seat.h)!;
    expect(beyond!.map((cell) => ISLAND.rectOf(cell)).some(({ x, y }) => Math.abs(x + AISLE / 2 - next.x) < 0.01 && Math.abs(y + AISLE / 2 - next.y) < 0.01)).toBe(true);
  });
});

describe('open ground', () => {
  const size = wholeCells(14, 10);

  it('gives a turn its own seat, and the next free one when that is taken', () => {
    const open = new OpenGround(GRID, [TOWN.rect]);
    const first = open.seat(3, size.w, size.h)!;
    expect(new OpenGround(GRID, [TOWN.rect]).seat(3, size.w, size.h)).toEqual(first);
    expect(open.seat(4, size.w, size.h)).not.toEqual(first);
    open.take({ ...first, ...size });
    const next = open.seat(3, size.w, size.h)!;
    expect(areasOverlap({ ...first, ...size }, { ...next, ...size })).toBe(false);
    expect(new OpenGround(GRID, [TOWN.rect]).seat(4, size.w, size.h)).toEqual(next);
  });

  it('a seat also has to be free on the other ground it is asked for', () => {
    const open = new OpenGround(GRID, [TOWN.rect]), seat = open.seat(0, size.w, size.h)!;
    expect(open.seat(0, size.w, size.h, new OpenGround(GRID, [{ ...seat, ...size }]))).not.toEqual(seat);
  });

  it('tells whether a rectangle is free, and none that reaches past the edge is', () => {
    const open = new OpenGround(GRID, [TOWN.rect]);
    expect(open.isOpen(at(FIRST_SPOT.x, FIRST_SPOT.y))).toBe(true);
    expect(open.isOpen(at(10, 10))).toBe(false);
    expect(open.isOpen(at(95, 0))).toBe(false);
  });

  it('finds the nearest free spot of a size, or none in reach', () => {
    const open = new OpenGround(GRID, [TOWN.rect]), spot = open.nearest(at(10, -5), Infinity)!;
    expect(refusalOn(FACTS, { ...spot, w: 14, h: 10 }, [TOWN])).toBeNull();
    expect(Math.hypot(spot.x - 10, spot.y + 5)).toBeLessThan(16);
    expect(open.nearest(at(-5, -5), 3)).toBeNull();
  });
});

describe('the nearest spot', () => {
  it('is the area itself where that is free, else one of its size, its colour kept', () => {
    const area = { ...at(60, 0), hue: 20 };
    expect(nearestSpotOn(GRID, area, [TOWN])).toBe(area);
    const moved = nearestSpotOn(GRID, { ...other.rect, hue: 20 }, [TOWN, other])!;
    expect(moved).toMatchObject({ w: 14, h: 10, hue: 20 });
    expect(refusalOn(FACTS, moved, [TOWN, other])).toBeNull();
  });

  it('is none where nothing is free', () => {
    expect(nearestSpotOn(GRID, at(0, 0), [{ id: 'all', name: null, rect: FACTS.bounds }])).toBeNull();
  });
});
