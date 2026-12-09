/**
 * countGuards.ts — the two shape checks the baseline parsers share (`codeSizeScopes`, `codeSizeLineBudget`). Internal to
 * `/measure`: deliberately not re-exported from the barrel. Pure.
 */

/** A finite, non-negative number. */
export const isCount = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v >= 0;

/** An array of non-empty strings (the array itself may be empty). */
export const isGlobList = (v: unknown): v is string[] => Array.isArray(v) && v.every((g) => typeof g === 'string' && g.length > 0);
