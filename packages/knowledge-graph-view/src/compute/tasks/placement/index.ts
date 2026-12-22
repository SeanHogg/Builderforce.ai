/**
 * The placement registry (PRD 43 B1a rule 4): camera → the pure task that lays the ONE MarkSet out for it. A new camera
 * is a row here (and its `PlacementCamera` name), never a branch in the stage.
 */

import type { KnowledgeGraph } from '@seanhogg/builderforce-memory/knowledge';
import type { IdleTask } from '../../../useIdleSteps';
import type { Placement, PlacementCamera } from '../../../stage/types';
import { once } from '../handler';
import type { StageModel } from '../stageModel';
import { placeGraph } from './graph';
import { placeFlow } from './flow';
import { placeWorld } from './world';
import { placeLevel } from './level';
import { placeMind } from './mindmap';
import { placeSequence } from './sequence';
import type { PlacementReq } from './request';
import { placeFeatures } from './features';
import { placeHeat } from './heat';
import { placeStyle } from './style';
import { placeSystem } from './system';
import { placeData } from './data';

export type PlacementBuilder = (g: KnowledgeGraph, model: StageModel, req: PlacementReq) => IdleTask<Placement>;

const world: PlacementBuilder = (g, model, req) => once(() => placeWorld(g, model, req));

export const PLACEMENTS: Readonly<Record<PlacementCamera, PlacementBuilder>> = {
    world,
    map: world,
    graph: placeGraph,
    '3d': (g, model, req) => once(() => placeLevel(g, model, req)),
    mind: (g, model, req) => once(() => placeMind(g, model, req)),
    sequence: (g, model, req) => once(() => placeSequence(g, model, req)),
    flow: (g, model, req) => once(() => placeFlow(g, model, req)),
    system: (g, model, req) => once(() => placeSystem(g, model, req)),
    heat: (_g, model, req) => once(() => placeHeat(model, req)),
    style: (g, model, req) => once(() => placeStyle(g, model, req)),
    features: (g, model, req) => once(() => placeFeatures(g, model, req)),
    data: (g, model, req) => once(() => placeData(g, model, req)),
};

export { VIEWPORT_BANDS, viewportBandOf, placementCacheKey, type PlacementReq } from './request';
