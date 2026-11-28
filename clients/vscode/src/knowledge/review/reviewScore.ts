/**
 * The ONE place a review's headline numbers are computed: the maintainability index and the count of fundamentals
 * failing. The run recorder calls it once when a run finishes and stores the result on the run record; nothing else
 * derives either number.
 *
 *   - missing: how many distinct finding kinds (the fundamentals the rules check) have at least one warning or error.
 *   - maintainability: 100 for a root with no findings, falling smoothly toward 0 as weighted findings pile up
 *     (an error counts {@link WEIGHT}.error, a warning .warn). Notes (`info`) are observations, not problems: they
 *     weigh nothing. The penalty is NORMALISED BY SIZE, so a big root is not scored worse just for being big:
 *     penalty per {@link FILES_PER_UNIT} files, 100 / (1 + (penalty / units) / {@link HALF}), where units is
 *     max(1, files / FILES_PER_UNIT) — a root of {@link FILES_PER_UNIT} files or fewer is scored as it stands.
 *     {@link HALF} points of penalty per unit is a score of 50.
 *
 * Pure: no `vscode`, no I/O.
 */

import type { Finding } from "@seanhogg/builderforce-memory/knowledge";

export interface RunScore {
  /** 0 to 100, whole; higher is better. */
  maintainability: number;
  /** Fundamentals failing. */
  missing: number;
}

/**
 * What a finding costs. An error (a broken fundamental) is worth about three warnings (a smell the person may accept);
 * the ratio keeps one stray error from outweighing a root's whole backlog, and a backlog of warnings from hiding errors.
 */
export const WEIGHT: Record<Finding["severity"], number> = { error: 4, warn: 1.5, info: 0 };
/** The weighted penalty, per size unit, at which maintainability reads 50: about 12 errors, or 33 warnings, in a 100-file root. */
export const HALF = 50;
/** One size unit: the files a root has before its penalty is spread thinner (a 1,000-file root takes ten units). */
export const FILES_PER_UNIT = 100;

/** `files` is how many files the review read (its report's `extracted`); absent ⇒ no size correction. */
export function scoreOfFindings(findings: readonly Finding[], files?: number): RunScore {
  const penalty = findings.reduce((sum, f) => sum + WEIGHT[f.severity], 0);
  const units = Math.max(1, (files ?? 0) / FILES_PER_UNIT);
  const failing = new Set(findings.filter((f) => f.severity !== "info").map((f) => f.kind));
  return { maintainability: Math.round(100 / (1 + penalty / units / HALF)), missing: failing.size };
}
