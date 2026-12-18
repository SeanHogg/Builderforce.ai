/**
 * The tool-ranker helpers of a run's fingerprint (spec §6, pipeline-bench D2 "one tool ranker"): which tools each model turn was
 * offered, read off the run's recorded turns. The driver kit records every turn's advertised names in the order the request sent
 * them ({@link advertisedToolNames}); the fingerprint reads them in canonical names (`canonicalRun`) and derives:
 *
 *  - `catalogOrderStable` (COMPARED across surfaces): every tool-carrying turn's list agrees with one total order, so the
 *    catalog's order never flips between turns and the vendor prompt cache stays warm (§1e). Every surface should report true.
 *  - `advertisedTools`, `catalogOrderHash`, `toolRanker` (INFORMATIONAL, reported per surface, not compared): the first
 *    tool-carrying turn's count, a stable hash of its ordered names, and its sorted set. Catalogs differ by surface by design
 *    (cloud offers `canvas_*`, VS Code offers git and file tools), so a cross-surface difference in them is not a finding.
 *
 * A "tool-carrying turn" advertised at least one tool; a run with none reports none of these, like `samplingByRoleOf`.
 */

import { fnv1a64Hex } from "@builderforce/code/hash";
import type { BenchTurn, Fingerprint } from "./contract.js";

/** A request's tool entry: OpenAI-style `{ type: "function", function: { name } }`, or a bare `{ name }`. */
type ToolEntry = { name?: unknown; function?: { name?: unknown } } | null | undefined;

/** The tool names a Brain stream call or a transport request advertised, in the order sent; `undefined` when it carried no tools array. */
export function advertisedToolNames(request: { tools?: unknown } | undefined): string[] | undefined {
  const tools = request?.tools;
  if (!Array.isArray(tools)) return undefined;
  const names: string[] = [];
  for (const entry of tools as ToolEntry[]) {
    const name = entry?.function?.name ?? entry?.name;
    if (typeof name === "string" && name) names.push(name);
  }
  return names;
}

/** The advertised lists of the turns that carried at least one tool, in turn order. */
const toolLists = (turns: readonly Pick<BenchTurn, "tools">[] | undefined): string[][] =>
  (turns ?? []).flatMap((turn) => (turn.tools?.length ? [turn.tools] : []));

/**
 * Whether every list agrees with one total order: the "comes before" edges of all lists (each list's neighbours) form no cycle.
 * A tool present in some lists and absent from others is fine; A-before-B in one list and B-before-A in another is not, nor is a
 * longer cycle spread over several lists. `undefined` for no lists.
 */
export function catalogOrderStableOf(turns: readonly Pick<BenchTurn, "tools">[] | undefined): boolean | undefined {
  const lists = toolLists(turns);
  if (lists.length === 0) return undefined;
  const after = new Map<string, Set<string>>();
  const indegree = new Map<string, number>();
  for (const list of lists) {
    for (const name of list) if (!indegree.has(name)) indegree.set(name, 0);
    for (let i = 1; i < list.length; i++) {
      const [from, to] = [list[i - 1]!, list[i]!];
      if (from === to) continue;
      const next = after.get(from) ?? new Set<string>();
      if (next.has(to)) continue;
      next.add(to);
      after.set(from, next);
      indegree.set(to, indegree.get(to)! + 1);
    }
  }
  // Kahn's topological sort: every tool is placed iff the edges are acyclic, i.e. one total order exists.
  const ready = [...indegree].filter(([, n]) => n === 0).map(([name]) => name);
  let placed = 0;
  while (ready.length) {
    const name = ready.pop()!;
    placed++;
    for (const to of after.get(name) ?? []) {
      const n = indegree.get(to)! - 1;
      indegree.set(to, n);
      if (n === 0) ready.push(to);
    }
  }
  return placed === indegree.size;
}

type RankerHelpers = Pick<Fingerprint["helpers"], "advertisedTools" | "catalogOrderHash" | "toolRanker" | "catalogOrderStable">;

/** The ranker helpers of a run, read off its (canonically named) turns; every field absent when no turn carried a tool. */
export function toolRankerOf(turns: readonly Pick<BenchTurn, "tools">[] | undefined): RankerHelpers {
  const first = toolLists(turns)[0];
  if (!first) return {};
  return {
    advertisedTools: first.length,
    catalogOrderHash: fnv1a64Hex(first.join(",")).slice(0, 12),
    toolRanker: [...first].sort().join(","),
    catalogOrderStable: catalogOrderStableOf(turns),
  };
}
