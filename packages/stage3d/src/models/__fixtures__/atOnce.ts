/** The readers that work in steps, each run to its end at once, for a test that asks only what comes out. */

import { twinModelSteps } from '../importModel';
import { finish, type Steps } from '../mesh/steps';
import { asciiStlCountSteps, objCountSteps } from '../mesh/triangles';
import { openModelSteps } from '../openModel';
import { readTwinSteps } from '../twin/twinRead';

const atOnce = <Asked extends unknown[], T>(steps: (...asked: Asked) => Steps<T>) => (...asked: Asked): T => finish(steps(...asked));

export const openModel = atOnce(openModelSteps);
export const readTwinModel = atOnce(twinModelSteps);
export const readTwin = atOnce(readTwinSteps);
export const countAsciiStl = atOnce(asciiStlCountSteps);
export const countObj = atOnce(objCountSteps);
