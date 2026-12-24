export function latestTs(times: Array<string | null | undefined>): number | null {
  let max = -Infinity;
  for (const t of times) {
    if (!t) continue;
    const ms = Date.parse(t);
    if (Number.isFinite(ms) && ms > max) max = ms;
  }
  return max === -Infinity ? null : max;
}
