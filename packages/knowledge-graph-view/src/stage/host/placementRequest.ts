/**
 * The placement request the host asks the worker for (`StageHost.tsx`): what each camera reads of the host's state. The world,
 * a system and an app are drawn from the stations (hidden ones are left out, Map and 3D only); only a package or deeper reads
 * the loaded symbols (the Sequence and a Graph path read them too). A field a camera does not read is left out of the
 * request, so it is not part of the placement's key either.
 */

import type { KnowledgeGraph } from '@seanhogg/builderforce-memory/knowledge';
import { drillFrameOf, isWorldCamera, type PlacementReq } from '../../compute/tasks/placement/request';
import { isStructuralLevel } from '../../surface/transit/levelFrames';
import type { PlacementCamera } from '../types';

/** What the host holds that a request is built from. */
export type PlaceInputs = Pick<PlacementReq, 'generation' | 'viewportBand' | 'channels' | 'symbols' | 'height' | 'changes' | 'moved' | 'schema'> & { graph: KnowledgeGraph; hiddenStations: readonly string[] };
/** The request as the compute hook takes it: `PlacementReq` with the resident graph in place of its id (the codec swaps it). */
export type PlaceRequest = Omit<PlacementReq, 'graph'> & { graph: KnowledgeGraph };

/**
 * The camera's request waits on an input still being read: the Data camera on its schema (`useDiagramSchema` keeps the last
 * one while a patched graph is re-read, so this is only the first read). Laid out early it would park every file, then jump.
 */
export const placementWaits = (camera: PlacementCamera, schema: PlacementReq['schema'] | null): boolean => camera === 'data' && !schema;

export function placementReqOf(i: PlaceInputs, camera: PlacementCamera, depth: number | undefined, drill: string | null, lod: number, pathId: string | null, method: string | null = null): PlaceRequest {
    const structural = isStructuralLevel(drillFrameOf(drill)?.level ?? 'world');
    return {
        graph: i.graph, generation: i.generation, camera, drill, unfolded: null, pins: [], pathId, viewportBand: i.viewportBand, lod, channels: i.channels,
        ...(depth === undefined ? {} : { depth }),
        ...(method ? { method } : {}),
        // Only the level scene (Map / 3D) has buildings to size; every other camera's key stays the same.
        ...((isWorldCamera(camera) || camera === '3d') && i.height ? { height: i.height } : {}),
        ...((isWorldCamera(camera) || camera === '3d') && structural && i.hiddenStations.length ? { hiddenStations: i.hiddenStations } : {}),
        // Only the World's code city captions its buildings with their working changes (`orders +12 −3`).
        ...(isWorldCamera(camera) && i.changes?.length ? { changes: i.changes } : {}),
        // And only there do people move parts of it.
        ...(isWorldCamera(camera) && i.moved ? { moved: i.moved } : {}),
        // Only the Data camera lays out the schema's tables (`compute/tasks/placement/data.ts`).
        ...(camera === 'data' && i.schema ? { schema: i.schema } : {}),
        ...((drill && !structural) || camera === 'sequence' || (camera === 'graph' && pathId) ? { symbols: i.symbols } : {}),
    };
}
