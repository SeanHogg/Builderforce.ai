/** The World's ground for everybody who lays something on it: the World itself and the API. No drawing in here. */
import { fixedSites, isDryLand, WORLD_BOUNDS } from './islandGround.js';
import { GroundGrid } from './openGround.js';

export * from './cityGround.js';
export * from './coastline.js';
export * from './groundRule.js';
export * from './islandGround.js';
export * from './openGround.js';
export * from './placedGround.js';
export * from './townSites.js';

/** The island, as the ground to lay areas on. */
export const ISLAND = new GroundGrid({ bounds: WORLD_BOUNDS, isDryLand, sites: fixedSites() });
