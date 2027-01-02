/**
 * The steps a World is built in, so that no one task builds all of it: the island, the sea, the HQ and the sessions' ground; then the
 * towns and the landmarks; then the scenery. A step only adds, and the last one is the whole World. `stagedBuild.ts` takes them in turn.
 */

import { createContext } from 'react';
import type { WorldLayer } from './worldLayers';

export const GROUND_STEP = 0, TOWN_STEP = 1, SCENERY_STEP = 2;
export const WHOLE_WORLD = SCENERY_STEP;

/** The layers that wait, by id; every other one is of the first step. */
const STEP_OF: Readonly<Record<string, number>> = { towns: TOWN_STEP, landmarks: TOWN_STEP };

export const stepOf = ({ id }: Pick<WorldLayer, 'id'>): number => STEP_OF[id] ?? GROUND_STEP;

/** How far a World is built: the last step in the scene, and the last one on show (-1: none). What is not on show yet is hidden. */
export interface Built { readonly mounted: number; readonly shown: number }

export const NOTHING_BUILT: Built = { mounted: GROUND_STEP, shown: -1 };
export const WHOLE_BUILT: Built = { mounted: WHOLE_WORLD, shown: WHOLE_WORLD };

/** How far the World of this stage is built. Away from a stage everything stands. */
export const BuiltContext = createContext<Built>(WHOLE_BUILT);
