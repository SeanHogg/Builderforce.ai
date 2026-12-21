/**
 * The bench report as markdown: a summary row per (prompt, surface), then the per-stage p50/p95 table of each, then the
 * consistency findings (new or known, and the known ones now closed) and budget breaches. Rendering only: every number comes from `report.ts`.
 */

import type { BudgetBreach } from "./baseline.js";
import type { ConsistencyFinding } from "./consistency.js";
import type { FindingRatchet } from "./knownFindings.js";
import type { BenchReport, CellReport, Distribution } from "./report.js";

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

function summaryRow(c: CellReport): (string | number)[] {
  const w = c.waste;
  return [
    c.promptId, c.surface, c.repeats, ms(c.endToEndMs), ms(c.overheadMs), firstToken(c), ms(c.modelTurns),
    c.answeredWithoutModel ? "yes" : "no", ms(c.promptTokensPerTurn), pct(c.cacheReadShare), ms(c.toolCalls),
    `${w.reReads}/${w.retries}/${w.abortedTurns}/${w.compactions}/${w.fallbacks}/${w.guardBlocks}`,
    ms(c.userStopMs), `${c.drift.changed} changed, ${c.drift.unrecorded} unrecorded`, standards(c),
  ];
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

export function renderMarkdown(report: BenchReport, findings: readonly ConsistencyFinding[], breaches: readonly BudgetBreach[], ratchet?: FindingRatchet): string {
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
    "## Consistency",
    "",
    ...consistencySection(findings, ratchet),
    "",
    "## Budget",
    "",
    breaches.length
      ? markdownTable(["prompt", "surface", "metric", "budget", "measured"], breaches.map((b) => [b.promptId, b.surface, b.metric, b.budget, Math.round(b.measured)]))
      : report.mode === "replay" ? "Inside budget." : "Not gated in this mode.",
  ];
  for (const c of report.cells) {
    parts.push("", `## ${c.promptId} · ${c.surface}`, "", stageTable(c));
    if (c.finishTurnsAvoided) parts.push("", `Model turns avoided at finish (p50 / p95) · ${ms(c.finishTurnsAvoided)}`);
    const cache = c.catalogCache;
    if (cache) parts.push("", `Tool catalog p50 / p95 ms · ${cache.hits} hits (${ms(cache.hitMs)}) · ${cache.misses} misses (${ms(cache.missMs)})`);
    if (c.errors.length) parts.push("", ...c.errors.map((e) => `- error: ${e}`));
  }
  return `${parts.join("\n")}\n`;
}
