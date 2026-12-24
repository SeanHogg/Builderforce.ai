/**
 * The deterministic held-out metrics (docs/specs/own-model.md §4, Eval): exact match and
 * ROUGE-L between a model output and the dataset's expected output, plus the latency
 * percentiles the `own_model.eval` span reports. Pure — no model calls, no I/O.
 */

/** Lowercased word tokens: runs of letters or digits in any script. */
export function evalTokens(text: string): string[] {
  return text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
}

/** 1 when the two texts are the same after case and whitespace normalisation, else 0. */
export function exactMatch(output: string, expected: string): number {
  const norm = (s: string) => s.trim().replace(/\s+/g, ' ').toLowerCase();
  return norm(output) === norm(expected) ? 1 : 0;
}

/** Length of the longest common subsequence of two token lists (two-row dynamic programme). */
export function lcsLength(a: readonly string[], b: readonly string[]): number {
  if (a.length === 0 || b.length === 0) return 0;
  let prev = new Array<number>(b.length + 1).fill(0);
  let curr = new Array<number>(b.length + 1).fill(0);
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      curr[j] = a[i - 1] === b[j - 1] ? prev[j - 1]! + 1 : Math.max(prev[j]!, curr[j - 1]!);
    }
    [prev, curr] = [curr, prev];
    curr.fill(0);
  }
  return prev[b.length]!;
}

/**
 * ROUGE-L F1 of `output` against `expected`: the LCS of their word tokens over each length,
 * combined as the harmonic mean. 0..1; two empty texts score 1, one empty text scores 0.
 */
export function rougeL(output: string, expected: string): number {
  const a = evalTokens(output);
  const b = evalTokens(expected);
  if (a.length === 0 && b.length === 0) return 1;
  const lcs = lcsLength(a, b);
  if (lcs === 0) return 0;
  const precision = lcs / a.length;
  const recall = lcs / b.length;
  return (2 * precision * recall) / (precision + recall);
}

/** The nearest-rank `p`-th percentile (0..100) of `values`; 0 for none. */
export function percentile(values: readonly number[], p: number): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((x, y) => x - y);
  const rank = Math.min(sorted.length, Math.max(1, Math.ceil((p / 100) * sorted.length)));
  return sorted[rank - 1]!;
}

export function meanOf(values: readonly number[]): number {
  return values.length === 0 ? 0 : values.reduce((n, v) => n + v, 0) / values.length;
}

/** Rounded for storage and spans (four decimals is well past what a held-out set can resolve). */
export const round4 = (value: number): number => Math.round(value * 10_000) / 10_000;
