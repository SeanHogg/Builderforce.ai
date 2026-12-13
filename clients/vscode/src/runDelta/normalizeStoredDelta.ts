/**
 * The ONE read-side normaliser for a persisted run-delta: rows written by older builds lack array fields the engine
 * now assumes (`dimensions`, a dimension's `measuredBy` / `reasons`, `blocking`). Every reader of a stored delta goes
 * through this on read, so the engine (`hasPendingAnalyzers`, `settlePendingAnalyzers`) never sees a missing array.
 * Pure; returns the same object when nothing is missing.
 */

import type { RunDelta } from "@builderforce/run-delta";

export function normalizeStoredDelta(delta: RunDelta): RunDelta {
  const raw = delta as unknown as { dimensions?: Array<Record<string, unknown>> | null; blocking?: unknown };
  const dimensions = Array.isArray(raw.dimensions) ? raw.dimensions : undefined;
  const dimsOk = !!dimensions && dimensions.every((d) => !!d && Array.isArray(d.measuredBy) && Array.isArray(d.reasons));
  if (dimsOk && Array.isArray(raw.blocking)) return delta;
  return {
    ...delta,
    dimensions: (dimensions ?? []).filter((d) => !!d).map((d) => ({
      ...d,
      measuredBy: Array.isArray(d.measuredBy) ? d.measuredBy : [],
      reasons: Array.isArray(d.reasons) ? d.reasons : [],
    })),
    blocking: Array.isArray(raw.blocking) ? raw.blocking : [],
  } as unknown as RunDelta;
}
