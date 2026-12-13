/**
 * engine/normalizeRunDelta.ts — the ONE read-side normaliser for a persisted run delta. Rows written by older builds lack
 * arrays every consumer now assumes: `dimensions`, a dimension's `measuredBy` / `reasons` / `findings`, and `blocking`
 * (a dimension may also be null). Missing or null ones become `[]`; a complete delta is returned as the same object.
 * Pure.
 */

import type { RunDelta } from '../contract.js';

type Loose = Record<string, unknown>;

const complete = (d: unknown): boolean =>
    !!d && Array.isArray((d as Loose).measuredBy) && Array.isArray((d as Loose).reasons) && Array.isArray((d as Loose).findings);

export function normalizeRunDelta(delta: RunDelta): RunDelta {
    const raw = delta as unknown as { dimensions?: unknown; blocking?: unknown };
    const dimensions = Array.isArray(raw.dimensions) ? (raw.dimensions as unknown[]) : undefined;
    if (dimensions && dimensions.every(complete) && Array.isArray(raw.blocking)) return delta;
    return {
        ...delta,
        dimensions: (dimensions ?? []).filter((d) => !!d).map((d) => {
            const dim = d as Loose;
            return {
                ...dim,
                measuredBy: Array.isArray(dim.measuredBy) ? dim.measuredBy : [],
                reasons: Array.isArray(dim.reasons) ? dim.reasons : [],
                findings: Array.isArray(dim.findings) ? dim.findings : [],
            };
        }),
        blocking: Array.isArray(raw.blocking) ? raw.blocking : [],
    } as unknown as RunDelta;
}
