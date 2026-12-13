/** The model vocabulary's fields and flags — see `frontend/src/lib/modelObjects.ts` for what each means and how it renders. */
import { COMMON_SPEC_FIELDS as COMMON } from './common.js';
import { SPEC_FLAGS as F, type SpecKindFlags } from './types.js';

/** Computed at render time from the rate card and the volume by a frontend `derive` closure; never stored, never authorable. */

/** The only spec-driven kind of the Models group (`evermind` has a bespoke body and is not a spec kind). */
export const MODEL_SPEC_FLAGS: Readonly<Record<'llm', SpecKindFlags>> = {
  llm: {
    model: F.none, instructions: F.none, parameters: F.none, promptObjectId: F.none,
    costPerMillionInput: F.none, costPerMillionOutput: F.none,
    tokensPerRequestIn: F.none, tokensPerRequestOut: F.none, monthlyRequests: F.none, cacheHitRate: F.none,
    latencyP50Ms: F.none, latencyP95Ms: F.none,
    costPerRequest: F.computed, projectedMonthlyCost: F.computed, monthlyTokens: F.computed, outputShare: F.computed,
    summary: COMMON.summary,
  },
};
