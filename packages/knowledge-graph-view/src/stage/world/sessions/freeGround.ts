/** The World's own open ground: the contract's grid (`worldGround/openGround.ts`) over the terrain that is drawn. Pure. */

import { GroundGrid, OpenGround } from '@builderforce/creation-canvas-contract';
import { WORLD_BOUNDS, fixedSites, isDryLand, type GroundRect } from '../terrain/worldTerrain';

export const WORLD_GROUND = new GroundGrid({ bounds: WORLD_BOUNDS, isDryLand, sites: fixedSites() });

export const freeGround = (taken: readonly GroundRect[]): OpenGround => new OpenGround(WORLD_GROUND, taken);

/** An area grown to the whole cells it and its aisle are in: a session on other cells is not touched by it. */
export const cellsAround = (area: GroundRect): GroundRect => WORLD_GROUND.cellsAround(area);
