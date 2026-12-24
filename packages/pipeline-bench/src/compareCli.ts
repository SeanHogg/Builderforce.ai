/**
 * `pnpm --dir packages/pipeline-bench bench compare --before <bench-report.json> --after <bench-report.json> [--remaining N]`
 *
 * Reads two bench reports, matches their cells (`compareReports`) and hands the measurements to the one deterministic
 * improvement decision (`evaluateImprovement`). Prints the decision as JSON, then a short markdown table. Exit 0 accept,
 * 1 repair, 2 exhausted, unmeasured or invalid input — the convention of `scripts/evaluate-improvement.mjs`. `--remaining`
 * (the repair rounds still authorized) defaults to 1, so a regression reads as `repair`. A timing row with enough paired
 * cells is decided by run-delta's paired statistics (`compareReports` sets its `paired` verdict): movement within noise
 * exits 0, only a significant slowdown is a regression.
 */

import { parseArgs } from "node:util";
import { resolve } from "node:path";
import { evaluateImprovement, type ImprovementMetric } from "@builderforce/code/measure";
import type { CliPorts } from "./cli.js";
import { compareReports, type BenchReportFile, type ReportComparison } from "./compare.js";
import { messageOf } from "./errors.js";

export type ComparePorts = Pick<CliPorts, "cwd" | "readJson" | "log">;

const show = (side: ImprovementMetric["before"]): string => (Array.isArray(side) ? `${side.length} cells` : String(side));

function markdown(comparison: ReportComparison, decision: ReturnType<typeof evaluateImprovement>): string {
  const lines = [
    `## Bench comparison: ${decision.next}`,
    "",
    `${comparison.matched} matched cell(s).`,
    "",
    "| Metric | Before | After | Delta | Target | Met |",
    "|---|---|---|---|---|---|",
    ...decision.results.map((r) => `| ${r.name} | ${r.before} | ${r.after} | ${r.delta} | ${r.target} | ${r.met ? "yes" : "no"}${r.paired ? ` (${r.paired})` : ""} |`),
  ];
  const sampled = comparison.metrics.filter((m) => Array.isArray(m.before));
  if (sampled.length) lines.push("", `Timings pair the matched cells' values: paired statistics decide a row that has enough pairs, otherwise its p50 does (${sampled.map((m) => `${m.name}: ${show(m.before)}`).join(", ")}).`);
  if (comparison.unmeasured.length) lines.push("", `Unmeasured (not counted as 0): ${comparison.unmeasured.join(", ")}.`);
  const unmatched = [...comparison.unmatched.before.map((c) => `${c.promptId}/${c.surface} (before only)`), ...comparison.unmatched.after.map((c) => `${c.promptId}/${c.surface} (after only)`)];
  if (unmatched.length) lines.push("", `Unmatched cells: ${unmatched.join(", ")}.`);
  if (comparison.unmatchedStages.length) lines.push("", `Unmatched stages: ${comparison.unmatchedStages.map((s) => `${s.promptId}/${s.surface} ${s.stage} (${s.side === "unsampled" ? "no samples" : `${s.side} only`})`).join(", ")}.`);
  const moved = comparison.stageEffects.filter((e) => !e.withinNoise);
  if (moved.length) {
    lines.push("", "| Stage that moved beyond noise | Pairs | Before ms | After ms |", "|---|---|---|---|");
    for (const e of moved) lines.push(`| ${e.promptId}/${e.surface} ${e.stage} | ${e.pairs} | ${e.beforeMs} | ${e.afterMs} |`);
  }
  return `${lines.join("\n")}\n`;
}

/** Run the compare sub-command; resolves to the exit code. */
export function compareMain(argv: readonly string[], ports: ComparePorts): number {
  try {
    const { values } = parseArgs({ args: [...argv], options: { before: { type: "string" }, after: { type: "string" }, remaining: { type: "string" } } });
    if (!values.before || !values.after) throw new Error("compare needs --before <bench-report.json> and --after <bench-report.json>");
    const remaining = Number(values.remaining ?? 1);
    const before = ports.readJson<BenchReportFile>(resolve(ports.cwd, values.before));
    const after = ports.readJson<BenchReportFile>(resolve(ports.cwd, values.after));
    const comparison = compareReports(before, after);
    const decision = evaluateImprovement(comparison.metrics, remaining);
    ports.log(JSON.stringify({ ...decision, matched: comparison.matched, unmatched: comparison.unmatched, unmeasured: comparison.unmeasured, stageEffects: comparison.stageEffects, unmatchedStages: comparison.unmatchedStages }));
    ports.log(markdown(comparison, decision));
    return decision.next === "accept" ? 0 : decision.next === "repair" ? 1 : 2;
  } catch (error) {
    ports.log(`pipeline-bench compare: ${messageOf(error)}`);
    return 2;
  }
}
