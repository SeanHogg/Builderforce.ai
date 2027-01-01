/**
 * The bench report as markdown: a summary row per (prompt, surface), then the per-stage p50/p95 table of each, then the
 * consistency findings (new or known, and the known ones now closed) and budget breaches. Rendering only: every number comes from `report.ts`.
 */

import { COMPUTE_NUMERIC_FIELDS, WORKFLOW_OPERATIONS, WORKFLOW_STAGES, formatComputeDevice, formatComputeField, type ComputeUseSummary } from "@builderforce/agent-run";
import { stageKey } from "./contract.js";
import type { Baseline, BudgetBreach } from "./baseline.js";
import type { ConsistencyFinding } from "./consistency.js";
import { efficiencySummary } from "./efficiencyFindings.js";
import type { FindingRatchet } from "./knownFindings.js";
import { MAX_MACHINE_FACTOR, pastMachineCap, type MachineSpeed } from "./machineSpeed.js";
import { dist, type BenchReport, type CellReport, type Distribution } from "./report.js";

/** A GitHub markdown table; `|` inside a cell is escaped. */
export function markdownTable(headers: readonly string[], rows: readonly (readonly (string | number)[])[]): string {
  const cell = (v: string | number) => String(v).replace(/\|/g, "\\|");
  return [
    `| ${headers.map(cell).join(" | ")} |`,
    `| ${headers.map(() => "---").join(" | ")} |`,
    ...rows.map((row) => `| ${row.map(cell).join(" | ")} |`),
  ].join("\n");
}

const ms = (d: Distribution | undefined): string => (d ? `${Math.round(d.p50)} / ${Math.round(d.p95)}` : "—");
/** First-token p50 / p95 per clock it was stamped on (`stream` delta or `completion` end), which differ and are never pooled. */
const firstToken = (c: CellReport): string => (c.firstTokenBySource
  ? c.firstTokenBySource.map((clock) => (clock.source ? `${ms(clock.ms)} (${clock.source})` : ms(clock.ms))).join(" · ")
  : ms(c.firstTokenMs));
const pct = (share: number): string => `${Math.round(share * 100)}%`;
/** Failed engineering standards (informational): the count and the ids, `0` when none failed, `—` when no ledger was stored. */
const standards = (c: CellReport): string => (c.standardsFails === undefined ? "—"
  : c.standardsFails ? `${c.standardsFails} (${(c.standardsFailed ?? []).join(", ")})` : "0");

/** A cell's on-device compute use: the device split, then each field's p50 or `unmeasured` (a replay cell, or a report that predates it). */
export function computeLine(compute: ComputeUseSummary | undefined): string {
  let line = `device ${compute ? formatComputeDevice(compute.device) : "unmeasured"}`;
  for (const field of COMPUTE_NUMERIC_FIELDS) line += ` · ${field} ${compute ? formatComputeField(compute.fields[field]) : "unmeasured"}`;
  return line;
}

function summaryRow(c: CellReport): (string | number)[] {
  const w = c.waste;
  return [
    c.promptId, c.surface, c.repeats, ms(c.endToEndMs), ms(c.overheadMs), firstToken(c), ms(c.modelTurns),
    c.answeredWithoutModel ? "yes" : "no", ms(c.promptTokensPerTurn), pct(c.cacheReadShare), ms(c.toolCalls),
    `${w.reReads}/${w.retries}/${w.abortedTurns}/${w.compactions}/${w.fallbacks}/${w.guardBlocks}`,
    ms(c.userStopMs), `${c.drift.changed} changed, ${c.drift.unrecorded} unrecorded`, standards(c),
  ];
}

/** Absent samples cannot retire a step. Only removal from the shared runtime registry can. */
export function measuredSteps(report: BenchReport, baseline?: Baseline): string {
  const active = new Set<string>(WORKFLOW_STAGES);
  for (const [operation, stage] of Object.entries(WORKFLOW_OPERATIONS)) active.add(stageKey(stage, operation));
  const keys = new Set(active);
  for (const budgets of [baseline?.defaults, ...Object.values(baseline?.prompts ?? {}).map(p => p.stages)]) {
    for (const key of Object.keys(budgets ?? {})) keys.add(key);
  }
  const samples = new Map<string, number[]>();
  for (const cell of report.cells) for (const span of cell.stages) {
    const key = stageKey(span.stage, span.operation);
    keys.add(key);
    const values = samples.get(key) ?? [];
    values.push(...span.samples);
    samples.set(key, values);
  }
  return markdownTable(["Step", "Status", "n", "p50 / p95 ms"], [...keys].map(key => {
    const values = samples.get(key);
    if (values?.length) return [key, "Measured", values.length, ms(dist(values))];
    return [key, active.has(key) ? "Not observed" : "Removed", 0, "n/a"];
  }));
}

function stageTable(c: CellReport): string {
  return markdownTable(
    ["stage", "operation", "p50 ms", "p95 ms", "n"],
    c.stages.map((s) => [s.stage, s.operation ?? "", Math.round(s.p50), Math.round(s.p95), s.samples.length]),
  );
}

/** The consistency section: every finding marked new (fails) or known (`baseline.json`), then the known findings now closed. */
function consistencySection(findings: readonly ConsistencyFinding[], ratchet: FindingRatchet | undefined): string[] {
  const known = new Set(ratchet?.known ?? []);
  const table = findings.length
    ? markdownTable(["status", "surface", "prompt", "field", "expected", "actual", "diverges at"], findings.map((f) => [known.has(f) ? "known" : "NEW", f.surface, f.prompt, f.field, f.expected, f.detail ? `${f.actual} (${f.detail})` : f.actual, f.divergesAt]))
    : "No findings: every surface took the same path.";
  const closed = ratchet?.closed ?? [];
  return closed.length
    ? [table, "", "### Closed since the baseline", "", "Drop them with `--update-baseline`.", "", ...closed.map((k) => `- ${k.divergence || "untriaged"}: ${k.id}`)]
    : [table];
}

const oneDecimal = (value: number): number => Math.round(value * 10) / 10;
const twoDecimals = (value: number): number => Math.round(value * 100) / 100;

/** The machine the run was measured on, and what its speed did to the ms budgets. */
function machineLine(machine: MachineSpeed | undefined): string {
  if (!machine) return "Machine speed not measured: the ms budgets are not scaled.";
  const measured = `${machine.cpuModel} · workload median ${oneDecimal(machine.medianMs)} ms (samples ${machine.samplesMs.map(oneDecimal).join(", ")})`;
  if (machine.ratio === undefined) return `${measured} · not calibrated: baseline.json has no machineReferenceMs, so the ms budgets are not scaled.`;
  const scaled = `${measured} · reference ${oneDecimal(machine.referenceMs ?? 0)} ms · ms budgets × ${twoDecimals(machine.factor)}`;
  return pastMachineCap(machine)
    ? `${scaled}. This machine is ${twoDecimals(machine.ratio)} times slower than the reference, past the cap of ${MAX_MACHINE_FACTOR}: a breach may be the machine, so rerun before reading it as a slowdown.`
    : scaled;
}

/** Breaches: the budget as `baseline.json` has it, then the factor and the scaled limit (× 1 for a count, or on a machine at full speed). */
const breachTable = (breaches: readonly BudgetBreach[]): string => markdownTable(
  ["prompt", "surface", "metric", "budget", "measured", "machine factor", "scaled limit"],
  breaches.map((b) => [b.promptId, b.surface, b.metric, b.budget, oneDecimal(b.measured), twoDecimals(b.factor ?? 1), oneDecimal(b.limit ?? b.budget)]),
);

export function renderMarkdown(report: BenchReport, findings: readonly ConsistencyFinding[], breaches: readonly BudgetBreach[], ratchet?: FindingRatchet, baseline?: Baseline): string {
  const parts = [
    `# Pipeline bench (${report.mode})`,
    "",
    "Distributions are p50 / p95. Waste = re-reads/retries/aborted turns/compactions/fallbacks/guard blocks. Standards fails = engineering standards failed in any repeat's ledger (informational, never gated).",
    "",
    markdownTable(
      ["prompt", "surface", "n", "end to end ms", "overhead ms", "first token ms", "model turns", "no model", "prompt tokens/turn", "cache read", "tool calls", "waste", "stop ms", "request drift", "standards fails"],
      report.cells.map(summaryRow),
    ),
    "",
    "## Measured time per step", "", measuredSteps(report, baseline), "",
    "## Consistency",
    "",
    ...consistencySection(findings, ratchet),
    "",
    "## Budget",
    "",
    machineLine(report.machine),
    "",
    breaches.length
      ? breachTable(breaches)
      : report.mode === "replay" ? "Inside budget." : "Not gated in this mode.",
  ];
  for (const c of report.cells) {
    parts.push("", `## ${c.promptId} · ${c.surface}`, "", stageTable(c));
    const checks = c.repeatChecks;
    if (checks) parts.push("", `Differences from the first run over ${checks.comparisons} repeats · requests ${checks.requestDifferences ?? "unmeasured"} · exact answer ${checks.answerDifferences} · verification ${checks.verificationDifferences ?? "unmeasured"}`);
    if (c.finishTurnsAvoided) parts.push("", `Model turns avoided at finish (p50 / p95) · ${ms(c.finishTurnsAvoided)}`);
    const cache = c.catalogCache;
    if (cache) parts.push("", `Tool catalog p50 / p95 ms · ${cache.hits} hits (${ms(cache.hitMs)}) · ${cache.misses} misses (${ms(cache.missMs)})`);
    if (c.efficiencyFindings !== undefined) parts.push("", `Efficiency findings (informational) · ${efficiencySummary(c)}`);
    parts.push("", `Compute use (p50) · ${computeLine(c.compute)}`);
    if (c.errors.length) parts.push("", ...c.errors.map((e) => `- error: ${e}`));
  }
  return `${parts.join("\n")}\n`;
}
