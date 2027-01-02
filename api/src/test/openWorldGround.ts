/** Ground of the World for tests that place something on it, found by the World's own rule, so that no test knows where a town stands. */
import { ISLAND, fixedSites, nearestSpotOn, type SessionAreaRect } from '@builderforce/creation-canvas-contract';

/** Open dry land of this size with nothing standing on it as the World was designed; its corner is at whole numbers. */
export function openWorldGround(w: number, h: number): SessionAreaRect {
  const found = nearestSpotOn(ISLAND, { x: 0, y: 0, w: w + 1, h: h + 1 }, fixedSites());
  if (!found) throw new Error(`the World has no open ground of ${w} by ${h}`);
  return { x: Math.ceil(found.x), y: Math.ceil(found.y), w, h };
}
