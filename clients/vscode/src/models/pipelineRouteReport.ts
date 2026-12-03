/**
 * `BuilderForce: Pipeline Route Report` — what the pipeline router did on THIS machine
 * over the last {@link REPORT_DAYS} days, read from the run usage ledger: runs, cost and
 * mean score per route, the score histogram, the misroute proxy (quick runs re-run on
 * the full pipeline, or failed), the threshold the evidence suggests, and the PreFetch
 * GATE column — the answer / prefetch / llm split with each route's accuracy (the share
 * of judged decisions the person accepted), from the same ledger rows. Opened as a
 * Markdown preview; nothing leaves the machine. How each run ended is its `run-outcome`
 * record, written at run end beside its usage rows.
 *
 * The fold and the arithmetic are shared (`routeRunRecords`, `summarizeRouteRuns`);
 * this module only renders — every line localized here from the report's NUMBERS (the
 * shared report carries no English of its own) — and {@link renderRouteReport} is pure
 * so it is tested without an editor.
 */

import * as vscode from "vscode";
import {
  DEFAULT_ROUTE_THRESHOLD,
  gateAcceptedSince,
  routeRunRecords,
  runOutcomesSince,
  summarizeGateRuns,
  summarizeRouteRuns,
  usageRowsSince,
  type GateReport,
  type RouteReport,
} from "@seanhogg/builderforce-brain-embedded";
import { MIN_QUICK_RUNS_FOR_SUGGESTION, type RouteTotals } from "@builderforce/pipeline-route";
import { MILLICENTS_PER_USD } from "@builderforce/spend-contract";
import { localBrainApplication } from "../localFirst/localFirstStore";
import { USAGE_RETENTION_DAYS } from "../localFirst/localFirstPartitionRegistry";
import { ensureWorkspaceDirs, workspacePaths } from "../workspace/workspacePaths";
import { messageOf } from "../shared/messageOf";

export const PIPELINE_ROUTE_REPORT_COMMAND = "builderforce.pipelineRouteReport";
/** The window the report reads: the usage ledger's retention window, so the rows it reads are never folded. */
export const REPORT_DAYS = USAGE_RETENTION_DAYS;

/** `vscode.l10n.t`'s shape, injected so the renderer stays pure. */
export type Translate = (message: string, ...args: Array<string | number>) => string;

const usd = (millicents: number): string => `$${(millicents / MILLICENTS_PER_USD).toFixed(2)}`;
const score = (n: number | null): string => (n == null ? "—" : n.toFixed(2));

/** A route's cost cell: the priced figure, and — never as a $0 — how many runs have no known price. */
function costCell(totals: RouteTotals, t: Translate): string {
  const unpriced = totals.unpricedRuns ?? 0;
  if (unpriced === 0) return usd(totals.costMc);
  if (unpriced >= totals.runs) return t("unpriced");
  return t("{0} + {1} unpriced", usd(totals.costMc), unpriced);
}

/** Ledger rows grouped by the stage-model policy the run recorded. */
export function renderPolicyGroups(rows: ReadonlyArray<{ policy?: string }>, t: Translate): string[] {
  const counts = new Map<string, number>();
  for (const row of rows) {
    const policy = row.policy === "tip" || row.policy === "role" ? row.policy : "unset";
    counts.set(policy, (counts.get(policy) ?? 0) + 1);
  }
  const lines = [`## ${t("Model policy")}`, "", `| ${t("Policy")} | ${t("Runs")} |`, "| --- | ---: |"];
  for (const policy of ["role", "tip", "unset"]) {
    if (counts.has(policy)) lines.push(`| ${policy} | ${counts.get(policy)} |`);
  }
  return lines;
}

/** Where the route report is written: the diagnostics folder, never a call-site literal. */
export function routeReportFile(diagnosticsDir: string): string {
  const root = diagnosticsDir.replace(/[/\\]+$/, "");
  return `${root}/pipeline-route-report.md`;
}

/** The report as Markdown. `gate` adds the PreFetch gate column. */
export function renderRouteReport(
  report: RouteReport,
  days: number,
  t: Translate,
  gate?: GateReport,
  policyRows?: ReadonlyArray<{ policy?: string }>,
): string {
  const lines: string[] = [`# ${t("Pipeline route report — last {0} days", days)}`, ""];
  if (report.runs === 0) {
    lines.push(t("No routed runs in this window. Runs are routed when builderforce.pipeline.routing is auto or always."));
    if (gate) lines.push("", ...renderGateColumn(gate, t));
    return `${lines.join("\n")}\n`;
  }
  lines.push(t("{0} routed runs. Threshold: {1} (builderforce.pipeline.routeThreshold).", report.runs, report.threshold.toFixed(2)), "");
  lines.push(
    `| ${t("Route")} | ${t("Runs")} | ${t("Cost")} | ${t("Avg score")} |`,
    "| --- | ---: | ---: | ---: |",
    `| ${t("Full pipeline")} | ${report.byRoute.full.runs} | ${costCell(report.byRoute.full, t)} | ${score(report.byRoute.full.avgScore)} |`,
    `| ${t("Quick pass")} | ${report.byRoute.quick.runs} | ${costCell(report.byRoute.quick, t)} | ${score(report.byRoute.quick.avgScore)} |`,
    "",
    `## ${t("Score histogram")}`,
    "",
    `| ${t("Score")} | ${t("Full pipeline")} | ${t("Quick pass")} |`,
    "| --- | ---: | ---: |",
    ...report.histogram.map((bin) => `| ${bin.from.toFixed(1)}–${bin.to.toFixed(1)} | ${bin.full} | ${bin.quick} |`),
    "",
    `## ${t("Misroutes")}`,
    "",
  );
  lines.push(
    report.misrouteRate == null
      ? t("No quick runs in this window.")
      : t(
        "{0} of {1} quick runs were re-run on the full pipeline within 30 minutes, or failed ({2}%).",
        report.misroutes,
        report.byRoute.quick.runs,
        Math.round(report.misrouteRate * 100),
      ),
    "",
    `## ${t("Suggested threshold")}`,
    "",
    suggestionLine(report, t),
  );
  if (gate) lines.push("", ...renderGateColumn(gate, t));
  if (policyRows && policyRows.length > 0) lines.push("", ...renderPolicyGroups(policyRows, t));
  return `${lines.join("\n")}\n`;
}

const pct = (n: number, of: number): string => (of > 0 ? `${Math.round((n / of) * 100)}%` : "—");

/** The PreFetch gate column: how many requests each route took, and how often its call was right. */
export function renderGateColumn(gate: GateReport, t: Translate): string[] {
  const lines = [`## ${t("PreFetch gate")}`, ""];
  if (gate.runs === 0) {
    lines.push(t("No requests went through the PreFetch gate in this window."));
    return lines;
  }
  const accuracy = (s: { judged: number; accepted: number }): string =>
    (s.judged > 0 ? t("{0} ({1} of {2})", pct(s.accepted, s.judged), s.accepted, s.judged) : "—");
  lines.push(
    t("{0} requests went through the gate. Accuracy is the share of its decisions the next request did not re-ask.", gate.runs),
    "",
    `| ${t("Gate route")} | ${t("Runs")} | ${t("Share")} | ${t("Accuracy")} |`,
    "| --- | ---: | ---: | ---: |",
    `| ${t("Answered without a model")} | ${gate.answer.runs} | ${pct(gate.answer.runs, gate.runs)} | ${accuracy(gate.answer)} |`,
    `| ${t("Facts gathered before the model")} | ${gate.prefetch.runs} | ${pct(gate.prefetch.runs, gate.runs)} | ${accuracy(gate.prefetch)} |`,
    `| ${t("Sent to the model")} | ${gate.llm.runs} | ${pct(gate.llm.runs, gate.runs)} | — |`,
  );
  if (gate.answeredBy.length > 0) {
    const by = gate.answeredBy.map((a) => `\`${a.actionId}\` ×${a.runs}`).join(", ");
    lines.push("", t("Answered by: {0}. Estimated saving: {1}.", by, usd(gate.savedCostMc)));
  }
  return lines;
}

function suggestionLine(report: RouteReport, t: Translate): string {
  const current = report.threshold.toFixed(2);
  // The report's own evidence floor (`@builderforce/pipeline-route`) — one number, not a copy.
  if (report.byRoute.quick.runs < MIN_QUICK_RUNS_FOR_SUGGESTION) {
    return t("Keep {0}: {1} quick runs so far, {2} are needed before a change is suggested.", current, report.byRoute.quick.runs, MIN_QUICK_RUNS_FOR_SUGGESTION);
  }
  const next = report.suggestedThreshold;
  if (next == null || next === report.threshold) return t("Keep {0}: the misroute rate is within the expected band.", current);
  return next < report.threshold
    ? t("Lower it to {0}: too many quick runs needed the full pipeline.", next.toFixed(2))
    : t("Raise it to {0}: quick runs rarely needed the full pipeline, so quick can take more.", next.toFixed(2));
}

/**
 * Where the report opens: `.builderforce/diagnostics/` in the open folder (resolved by the
 * one path resolver), else an untitled document when no folder is open.
 */
async function reportDocumentUri(content: string): Promise<vscode.Uri> {
  const root = vscode.workspace.workspaceFolders?.[0]?.uri.fsPath;
  if (!root) return (await vscode.workspace.openTextDocument({ content, language: "markdown" })).uri;
  const paths = workspacePaths(root);
  ensureWorkspaceDirs(paths);
  const uri = vscode.Uri.file(routeReportFile(paths.diagnostics));
  await vscode.workspace.fs.writeFile(uri, new TextEncoder().encode(content));
  return uri;
}

/** Read the ledger, render the report, write it under diagnostics and open it as a Markdown preview. */
async function showRouteReport(ctx: vscode.ExtensionContext): Promise<void> {
  const local = localBrainApplication(ctx);
  const since = new Date(Date.now() - REPORT_DAYS * 86_400_000);
  const [rows, outcomes, gateAccepted] = await Promise.all([
    usageRowsSince(local.store, local.deviceId, since),
    runOutcomesSince(local.store, local.deviceId, since),
    gateAcceptedSince(local.store, local.deviceId, since),
  ]);
  const threshold = vscode.workspace.getConfiguration("builderforce").get<number>("pipeline.routeThreshold") ?? DEFAULT_ROUTE_THRESHOLD;
  // A quick run recorded as failed counts as misrouted, as does one re-run on the full pipeline.
  const report = summarizeRouteRuns(routeRunRecords(rows, undefined, outcomes), { threshold });
  const content = renderRouteReport(report, REPORT_DAYS, vscode.l10n.t, summarizeGateRuns(rows, gateAccepted), rows);
  await vscode.commands.executeCommand("markdown.showPreview", await reportDocumentUri(content));
}

export function registerPipelineRouteReport(ctx: vscode.ExtensionContext): void {
  ctx.subscriptions.push(
    vscode.commands.registerCommand(PIPELINE_ROUTE_REPORT_COMMAND, () =>
      showRouteReport(ctx).catch((e: unknown) => {
        void vscode.window.showErrorMessage(vscode.l10n.t("The pipeline route report could not be built: {0}", messageOf(e)));
      }),
    ),
  );
}
