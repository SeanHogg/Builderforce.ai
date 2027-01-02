/**
 * Test data the World and the API share (`@builderforce/creation-canvas-contract/testing`): Make Town was moved onto a part of the ground
 * a session is stored on, with another session right beside it, so the first one is shown somewhere else. Never imported by product code.
 */
import { DESIGN_LAYOUT, readWorldLayout, sitesAsLaid, worldThingId, type WorldLayout } from '../worldLayout.js';
import type { PlacedSessionArea } from '../sessionArea.js';
import { ISLAND, fixedSites, nearestSpotOn, standPlaced, type FixedSite } from './index.js';

const strip = nearestSpotOn(ISLAND, { x: 0, y: 0, w: 61, h: 11 }, fixedSites());
if (!strip) throw new Error('the World has no open ground for this case');
const WEST = Math.ceil(strip.x), NORTH = Math.ceil(strip.y);
const town = fixedSites().find(({ id }) => id === 'make')!.rect;

/** As it is stored: the town covers its two western columns now. */
const shut: PlacedSessionArea = { x: WEST + 20, y: NORTH, w: 14, h: 10, hue: 20 };
/** Right beside it, so there is no room to move over by a little. */
const next: PlacedSessionArea = { x: shut.x + shut.w, y: NORTH, w: 14, h: 10, hue: 120 };
/** Read as it is when it is stored: to a hundredth. */
const layout: WorldLayout = readWorldLayout({
  ...DESIGN_LAYOUT, things: { [worldThingId('town', 'make')]: { x: shut.x + 2 - town.w / 2, z: NORTH + 5, w: town.w, d: town.h } },
});
const sites: readonly FixedSite[] = sitesAsLaid(fixedSites(), layout);

/** When each was made. */
const madeAt = { shut: '2026-12-01T00:00:00.000Z', next: '2026-12-02T00:00:00.000Z' } as const;
const shown = standPlaced(ISLAND, [{ id: 'shut', createdAt: madeAt.shut, area: shut }, { id: 'next', createdAt: madeAt.next, area: next }], sites).get('shut');
if (!shown) throw new Error('the World has no ground left for this case');

export const MOVED_TOWN_CASE = {
  layout, shut, next, madeAt,
  /** Where the first session is shown. */
  shown,
  /** Free ground between the town and the second session, which the first one's stored area still covers. */
  freeStrip: { x: shut.x + 5, y: NORTH + 1, w: 6, h: 5, hue: 200 } satisfies PlacedSessionArea,
  /** Ground the first session is shown on, and nobody is stored on. */
  onShown: { x: shown.x + 4, y: shown.y + 2, w: 6, h: 5, hue: 200 } satisfies PlacedSessionArea,
} as const;
