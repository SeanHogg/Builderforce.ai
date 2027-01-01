/** The readers that work in steps, each run to its end at once, for a test that asks only what comes out. */

import type { MeshFormat } from '@builderforce/creation-canvas-contract';
import { restedModel } from '../importModel';
import { meshPreviewSteps } from '../mesh/meshPreview';
import { finish, type Steps } from '../mesh/steps';
import { asciiStlCountSteps, objCountSteps, type GeometryTriangle } from '../mesh/triangles';
import { openModelSteps, type ModelFile, type OpenAs } from '../openModel';
import { plainModelSteps } from '../reader/readerJobs';
import { readTwinSteps } from '../twin/twinRead';

const atOnce = <Asked extends unknown[], T>(steps: (...asked: Asked) => Steps<T>) => (...asked: Asked): T => finish(steps(...asked));

export const openModel = atOnce(openModelSteps);
export const readTwinModel = atOnce(function* (file: ModelFile, as: { id: string; name: string }, judged?: OpenAs) {
  return yield* restedModel(yield* plainModelSteps({ file, ...judged }), file, as);
});
export const readTwin = atOnce(readTwinSteps);
export const countAsciiStl = atOnce(asciiStlCountSteps);
export const countObj = atOnce(objCountSteps);
export const parsePreviewTriangles = (data: ArrayBuffer, format?: MeshFormat | null): GeometryTriangle[] => finish(meshPreviewSteps({ data, format })).triangles;
