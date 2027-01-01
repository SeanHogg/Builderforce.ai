/** Lower limits for one test, so that no large file is needed to reach them. Put back after each test of the file that imports this. */

import { afterEach } from 'vitest';
import { MODEL_LIMITS, type ModelLimits } from '../modelLimits';

const LIMITS: ModelLimits = { ...MODEL_LIMITS };

export const limitTo = (limits: Partial<ModelLimits>): void => { Object.assign(MODEL_LIMITS, limits); };

afterEach(() => { limitTo(LIMITS); });
