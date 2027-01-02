import { describe, expect, it } from 'vitest';
import type { SessionAreaRect } from './sessionArea';
import { ISLAND, TOWN_ROADS, fixedSites, isDryLand, type TownId } from './worldGround/index';
import { sitesAsLaid, worldThingId } from './worldLayout';
import { ROAD_CLEARANCE, roadBetween, roadBlocks, type RoadPoint } from './worldRoads';

const rect = (x: number, y: number, w: number, h: number): SessionAreaRect => ({ x, y, w, h });
const A = rect(0, 0, 10, 10), B = rect(40, 0, 10, 10), WALL = rect(20, -5, 10, 35);
const dry = () => true;

/** The nearest the road comes to a rectangle, looked at every tenth of a unit; 0 inside it. */
function nearest(road: readonly RoadPoint[], { x, y, w, h }: SessionAreaRect): number {
  let least = Infinity;
  for (let i = 1; i < road.length; i += 1) {
    const a = road[i - 1]!, b = road[i]!, steps = Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) * 10);
    for (let step = 0; step <= steps; step += 1) {
      const px = a.x + ((b.x - a.x) * step) / steps, pz = a.z + ((b.z - a.z) * step) / steps;
      // To the nearer side of it, as the clearance is kept: a corner is passed at the clearance along both sides.
      least = Math.min(least, Math.max(x - px, px - x - w, y - pz, pz - y - h, 0));
    }
  }
  return least;
}

describe('the way a road takes', () => {
  it('is straight from edge to edge where nothing is in between', () => {
    expect(roadBetween(A, B, [rect(20, 20, 5, 5)], dry)).toEqual([{ x: 10, z: 5 }, { x: 40, z: 5 }]);
  });

  it('regression: goes round the nearer corners of what is in between, and keeps clear of it', () => {
    const road = roadBetween(A, B, [WALL], dry)!;
    expect(road).toHaveLength(4);
    expect(road[1]!.x).toBeCloseTo(20 - ROAD_CLEARANCE, 6);
    expect(road[1]!.z).toBeCloseTo(-5 - ROAD_CLEARANCE, 6);
    expect(road[2]!.x).toBeCloseTo(30 + ROAD_CLEARANCE, 6);
    expect(nearest(road, WALL)).toBeGreaterThanOrEqual(ROAD_CLEARANCE - 1e-6);
    expect(roadBetween(A, B, [WALL], dry)).toEqual(road);
  });

  it('regression: takes the longer way where the shorter one is water', () => {
    const road = roadBetween(A, B, [WALL], (_x, z) => z > -3)!;
    expect(Math.max(...road.map(({ z }) => z))).toBeCloseTo(30 + ROAD_CLEARANCE, 6);
  });

  it('there is none between towns that touch, nor where no dry way goes round', () => {
    expect(roadBetween(A, rect(10, 0, 10, 10), [], dry)).toBeNull();
    expect(roadBetween(A, B, [WALL], (_x, z) => z > -3 && z < 25)).toBeNull();
  });
});

describe('the roads of the island', () => {
  const rectOf = (sites: ReturnType<typeof fixedSites>, id: string) => sites.find((site) => site.id === id)!.rect;
  const roadOn = (sites: ReturnType<typeof fixedSites>, from: TownId, to: TownId) =>
    roadBetween(rectOf(sites, from), rectOf(sites, to), roadBlocks(sites, from, to), isDryLand);

  it('regression: as the towns were designed every road is straight', () => {
    for (const [from, to] of TOWN_ROADS) expect(roadOn(fixedSites(), from, to), `${from}-${to}`).toHaveLength(2);
  });

  it.each([
    ['reach', 80, -10], ['run', 85, 5], ['make', 75, 30], ['account', -85, 30],
  ] as const)('regression: with %s moved to %i, %i no road crosses the HQ, the city or another town', (town, x, z) => {
    const { w, h } = rectOf(fixedSites(), town);
    const sites = sitesAsLaid(fixedSites(), { things: { [worldThingId('town', town)]: { x, z, w, d: h } } });
    let bent = 0;
    for (const [from, to] of TOWN_ROADS) {
      const road = roadOn(sites, from, to);
      expect(road, `${from}-${to}`).not.toBeNull();
      if (road!.length > 2) bent += 1;
      for (const site of sites) if (site.id !== from && site.id !== to) expect(nearest(road!, site.rect), `${from}-${to} past ${site.id}`).toBeGreaterThan(1);
      for (const at of road!) expect(ISLAND.facts.isDryLand(at.x, at.z)).toBe(true);
    }
    expect(bent).toBeGreaterThan(0);
  });

  it('regression: one kiosk or building that was moved does not turn a road', () => {
    const sites = sitesAsLaid(fixedSites(), { things: { 'building:a': { x: -44, z: 22.5, w: 3, d: 3 }, 'district:b': { x: 0, z: 60, w: 4, d: 4 } } });
    expect(roadOn(sites, 'make', 'run')).toHaveLength(2);
    expect(roadBlocks(sites, 'make', 'run')).toContainEqual({ x: -2, y: 58, w: 4, h: 4 });
  });
});

it('regression: Run and Measure Town are four lots wide and stand clear of the city and the water', () => {
  const sites = fixedSites(), city = sites.filter(({ site }) => site === 'city');
  for (const [id, x, z] of [['run', -41.5, 35], ['measure', 43, 31]] as const) {
    const { rect: ground } = sites.find((site) => site.id === id)!;
    expect(ground.w).toBeCloseTo(22.6, 6);
    expect(ground.x + ground.w / 2).toBeCloseTo(x, 6);
    expect(ground.y + ground.h / 2).toBeCloseTo(z, 6);
    for (const { rect: other } of city) {
      const apart = Math.max(ground.x - other.x - other.w, other.x - ground.x - ground.w, ground.y - other.y - other.h, other.y - ground.y - ground.h);
      expect(apart).toBeGreaterThan(0.5);
    }
    for (const [cx, cz] of [[ground.x, ground.y + ground.h], [ground.x + ground.w, ground.y + ground.h]] as const) expect(isDryLand(cx, cz)).toBe(true);
  }
});
