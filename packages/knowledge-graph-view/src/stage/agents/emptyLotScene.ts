/**
 * What the empty lot draws: the World with no code in it, placed by the same `placeWorld` as a reviewed repository. Its
 * camera is the world's own opening view (the design's distance 52 round the HQ, M:1957), so the places standing round the
 * plaza are in view, and a pan reaches every one of them. Pure.
 */

import { buildStageModel, type StageModel } from '../../compute/tasks/stageModel';
import type { CityMoves } from '../../compute/tasks/placement/request';
import { emptyLotApproaches, placeWorld } from '../../compute/tasks/placement/world';
import { EMPTY_GRAPH } from '../../emptyGraph';
import { LANDMARK_SITES } from '../world/landmarks/landmarkSites';
import type { Placement } from '../types';

/** `moved`: where people put the HQ; its plaza and the roads from it follow. */
export function emptyLotScene(moved?: CityMoves): { model: StageModel; placement: Placement } {
    const model = buildStageModel(EMPTY_GRAPH);
    const placement = placeWorld(EMPTY_GRAPH, model, { graph: 0, generation: model.marks.generation, camera: 'world', drill: null,
        viewportBand: 0, pins: [], pathId: null, unfolded: null, lod: 0, ...(moved ? { moved } : {}) }, emptyLotApproaches(LANDMARK_SITES.gate.home, moved?.hq));
    return { model, placement };
}
