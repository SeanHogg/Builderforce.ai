/**
 * The extract-cache sweep a finished person's review runs (AE-G077 Phase 2). The review has ended and holds nothing, but the
 * root's background L3 pass may be in flight: a body it extracted whose manifest entry has not landed yet is in neither keep-set
 * of `collectExtracted`. So the sweep takes the SAME exclusion the idle sweep has (`passes.run("sweep")`): `preemptBackground`
 * aborts and awaits the root's running pass and holds new ones off until the sweep ends, then releases.
 */

import { collectExtracted, type ExtractedCollectDeps } from "./extractedSweep";
import { preemptBackground } from "./indexLevels";

export interface PostReviewSweepDeps extends ExtractedCollectDeps {
  rootId: string;
}

/** Seams, for tests. */
export interface PostReviewSweepSeams {
  preempt?: (rootId: string) => Promise<() => void>;
  collect?: (deps: ExtractedCollectDeps) => Promise<number>;
}

/** Collects the folder's extract cache with the root's background passes held off. Never rejects. */
export async function sweepAfterReview(deps: PostReviewSweepDeps, seams: PostReviewSweepSeams = {}): Promise<number> {
  const { rootId, ...collectDeps } = deps;
  let release: (() => void) | undefined;
  try {
    release = await (seams.preempt ?? preemptBackground)(rootId);
    return await (seams.collect ?? collectExtracted)(collectDeps);
  } catch (error) {
    deps.log("extract cache sweep", error);
    return 0;
  } finally {
    release?.();
  }
}
