/** Compare lower-is-better measurements from the same scope. No clock, model or host I/O. */
export interface ImprovementMetric {
  name: string;
  before: number;
  after: number;
  target?: number;
}

const valid = (value: unknown) => Number.isFinite(value) && Number(value) >= 0;

export function evaluateImprovement(metrics: readonly ImprovementMetric[], remaining: number) {
  if (!Array.isArray(metrics) || metrics.length > 100) throw new Error("Expected up to 100 measurements");
  if (!Number.isSafeInteger(remaining) || remaining < 0) throw new Error("Invalid remaining repair budget");
  const names = new Set<string>();
  const results = metrics.map((metric: ImprovementMetric) => {
    const { name, before, after, target = before } = metric ?? {};
    if (typeof name !== "string" || !name.trim() || names.has(name.trim()) || ![before, after, target].every(valid)) {
      throw new Error("Expected distinct names and finite nonnegative measurements");
    }
    names.add(name.trim());
    return { name: name.trim(), before, after, target, delta: after - before, met: after <= target && after <= before };
  });
  const missed = results.some(m => !m.met);
  const next = !results.length ? "unmeasured" : missed ? (remaining > 0 ? "repair" : "exhausted") : "accept";
  return { next, remaining, results };
}
