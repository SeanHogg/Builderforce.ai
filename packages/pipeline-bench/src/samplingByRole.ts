/**
 * The `samplingByRole` helper of a run's fingerprint (spec §6, pipeline-bench D4): the temperature each model role asked with,
 * read off the run's recorded turns. Every surface asks through the ONE role table (`samplingFor`, agent-run
 * `policy/model/sampling.ts`), so the same prompt reports the same map everywhere; a surface whose transport decides its own
 * sampling shows up here as a `helpers.samplingByRole` finding.
 *
 * A role whose turns all asked with one temperature reports that number. A role whose turns asked with DIFFERENT temperatures
 * is flagged, never resolved first-wins: it reports every distinct temperature, sorted, so the conflict itself is the finding.
 * Turns that named none are not counted; a run with none at all reports none.
 */

import type { BenchTurn } from "./contract.js";

/** The temperature each role asked with (an array when its turns disagree), or `undefined` when no turn named one. */
export function samplingByRoleOf(
  turns: readonly Pick<BenchTurn, "role" | "temperature">[] | undefined,
): Record<string, number | number[]> | undefined {
  const seen = new Map<string, Set<number>>();
  for (const turn of turns ?? []) {
    if (turn.temperature === undefined) continue;
    const values = seen.get(turn.role) ?? new Set<number>();
    values.add(turn.temperature);
    seen.set(turn.role, values);
  }
  if (seen.size === 0) return undefined;
  const byRole: Record<string, number | number[]> = {};
  for (const [role, values] of seen) {
    const sorted = [...values].sort((a, b) => a - b);
    byRole[role] = sorted.length === 1 ? sorted[0]! : sorted;
  }
  return byRole;
}

/** The temperature a Brain stream call or a transport request names, if it names one. */
export function askedTemperature(request: { temperature?: unknown; sampling?: { temperature?: unknown } } | undefined): number | undefined {
  const value = request?.sampling?.temperature ?? request?.temperature;
  return typeof value === "number" && Number.isFinite(value) ? value : undefined;
}
