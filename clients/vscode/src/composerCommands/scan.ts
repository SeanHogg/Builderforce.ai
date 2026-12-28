import { runScanAction } from "@builderforce/agent-tools/prefetch";
import { scanInWorker } from "../runDelta/deltaWorkerHost";
import { buildLocalCapabilityProvider } from "../tools/localCapabilities";
import * as path from "node:path";
import * as vscode from "vscode";
import { scanGraphBuild } from "../knowledge/scanGraphBuild";
import { scanTestCases } from "./scanTestCases";
import { CODE_BADGES } from "@builderforce/agent-tools/knowledge";
import { rootForPath } from "../knowledge/knowledgeRoots";
import { loadGraph, reviewRoot, workspaceFolders } from "../knowledge/knowledgeService";
import { assertHostMemoryResampled } from "../knowledge/hostMemoryLow";
import type { ComposerCommandExecutor } from "@seanhogg/builderforce-brain-embedded/composerCommands";
import { coverageSummaryLines, ESLINT_CONFIG_FILES, lintProjectsLines, MAX_COVERAGE_SUMMARY_BYTES, SCAN_LIMIT, type ComposerCommandText, type ComposerWorkspacePort } from "@builderforce/composer-commands";
import { scanLint } from "./scanLint";
import { projectLabel } from "./scanLintMessage";
import { scanText } from "./scanLabels";
import { excludeGlob } from "../shared/ignoredCacheDir";

const active = new Set<string>();
const limit = SCAN_LIMIT;

async function coverageSummaries(root: string): Promise<string[]> {
  const pattern = new vscode.RelativePattern(vscode.Uri.file(root), "**/coverage-summary.json");
  const summaries = await vscode.workspace.findFiles(pattern, excludeGlob());
  const read = async (uri: vscode.Uri): Promise<{ name: string; raw: string | undefined }> => {
    const name = path.relative(root, uri.fsPath);
    try {
      // Too large to read (or unreadable): no text, so the shared line says "Unavailable".
      if ((await vscode.workspace.fs.stat(uri)).size > MAX_COVERAGE_SUMMARY_BYTES) return { name, raw: undefined };
      return { name, raw: Buffer.from(await vscode.workspace.fs.readFile(uri)).toString("utf8") };
    } catch {
      return { name, raw: undefined };
    }
  };
  // One at a time: a repository can hold hundreds of summaries, and each read is bounded.
  const read1: Array<{ name: string; raw: string | undefined }> = [];
  for (const uri of summaries) read1.push(await read(uri));
  return coverageSummaryLines(scanText(), read1);
}

async function graphScan(secrets: vscode.SecretStorage, folder: string): Promise<string[]> {
  const root = rootForPath(folder, workspaceFolders());
  if (!root) throw Error(vscode.l10n.t("Unavailable: {0}", folder));
  await assertHostMemoryResampled("composer.scan");
  const graphBuild = scanGraphBuild();
  const review = reviewRoot(secrets, root, { history: false, graphBuild });
  const plan = await review.backgroundPlan();
  const report = await review.run({ plan, judgeFiles: 0, modelCalls: 0 });
  const graph = await loadGraph(secrets, root.rootId, {}, undefined, undefined, { graphBuild });
  if (!graph || report.aborted) throw Error(vscode.l10n.t("Unavailable: {0}", root.title));
  const measured = graph.nodes.filter(node => node.kind === "file" && typeof node.badges?.[CODE_BADGES.coverage] === "number");
  const priority = { error: 0, warn: 1, info: 2 };
  const findings = [...graph.findings].sort((a, b) => priority[a.severity] - priority[b.severity]);
  const lines = [vscode.l10n.t("Visualizer findings: {0}. Skipped paths: {1}. Read or extraction errors: {2}.",
    findings.length, plan.plan.skipped.length, report.readErrors + report.extractErrors),
    ...findings.slice(0, limit).map(f => `${f.kind} · ${f.nodes.slice(0, 3).join(", ")}`),
    ...(report.analyzerStatus ?? []).map(s => `${s.id} · ${s.status} · ${s.reason ?? ""}`),
    vscode.l10n.t("Files with measured line coverage: {0}. Files with measured zero coverage: {1}.",
      measured.length, measured.filter(n => n.badges?.[CODE_BADGES.coverage] === 0).length)];
  const cases = await scanTestCases(root, plan.files, limit);
  lines.push(vscode.l10n.t("Test-case review candidates: {0}. Test files without extracted cases: {1}.", cases.count, cases.unmeasured), ...cases.details);
  if (!measured.length) lines.push(vscode.l10n.t("Line coverage unavailable. Import an LCOV or Istanbul coverage report."));
  else lines.push(...measured.filter(n => Number(n.badges?.[CODE_BADGES.coverage]) < 1)
    .sort((a, b) => Number(a.badges?.[CODE_BADGES.coverage]) - Number(b.badges?.[CODE_BADGES.coverage]))
    .slice(0, limit).map(n => `${n.ref} · ${Math.round(Number(n.badges?.[CODE_BADGES.coverage]) * 100)}%`));
  if (graph.stats.truncated || findings.length > limit) lines.push(vscode.l10n.t("Partial listing. Open the Visualizer for details."));
  return lines;
}

export function scanExecutor(secrets: vscode.SecretStorage, port: ComposerWorkspacePort, text: ComposerCommandText, fix: boolean): ComposerCommandExecutor {
  return async (args, context) => {
    const folders = port.folders();
    const folder = folders.length === 1 ? folders[0] : await port.pickFolder(text.pickFolder);
    if (!folder) return { kind: "text", tone: "info", lines: [text.noFolderChosen] };
    const root = folder.path;
    if (!vscode.workspace.isTrusted || active.has(root)) {
      return { kind: "text", tone: "error", lines: [vscode.l10n.t("Scanning requires a trusted folder with no other composer scan in progress.")] };
    }
    active.add(root);
    try {
      const lines: string[] = [];
      if (!fix) {
        const result = await runScanAction(args, buildLocalCapabilityProvider(root).repoRead, context?.signal, scanInWorker);
        if (Object.keys(args).length || !result.data?.ok) {
          return { kind: "text", tone: result.data?.ok ? "info" : "error", lines: result.text.split("\n") };
        }
        if (result.data.total || result.data.truncated) lines.push(...result.text.split("\n"));
      }
      const configs = await vscode.workspace.findFiles(new vscode.RelativePattern(vscode.Uri.file(root),
        `**/{${ESLINT_CONFIG_FILES.join(",")}}`), excludeGlob());
      const projects = [...new Set(configs.map(uri => path.dirname(uri.fsPath)))].sort();
      if (!projects.length) projects.push(root);
      // The ESLint step is the shared one (`lintProjectsLines`, also the web's): this host only runs the process and checks for open edits.
      const linted = await lintProjectsLines({
        text: scanText(), projects, fix,
        run: (project, applyFix) => scanLint(project, applyFix, projects.filter(other => other.startsWith(project + path.sep)), root),
        where: project => projectLabel(root, project),
        relative: file => path.relative(root, file),
        hasUnsavedChanges: () => vscode.workspace.textDocuments.some(doc => doc.isDirty && vscode.workspace.getWorkspaceFolder(doc.uri)?.uri.fsPath === root),
        limit,
      });
      if (linted.refused !== undefined) return { kind: "text", tone: "error", lines: [linted.refused] };
      lines.push(...linted.lines);
      const offerFix = linted.offerFix;
      let graphFailed = false;
      try {
        if (!fix) lines.push(...await graphScan(secrets, root));
      } catch (err) {
        graphFailed = true;
        lines.push(scanText().unavailable(`Visualizer · ${String(err)}`));
      }
      try {
        lines.push(...await coverageSummaries(root));
      } catch (err) {
        lines.push(scanText().unavailable(`coverage-summary.json · ${String(err)}`));
      }
      return { kind: "text", tone: graphFailed ? "error" : "info", lines,
        ...(!fix && offerFix ? { actions: [{ label: scanText().fixAction, command: "/scan-fix" }] } : {}) };
    } finally {
      active.delete(root);
    }
  };
}
