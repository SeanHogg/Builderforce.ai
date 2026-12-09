import * as path from "node:path";
import * as vscode from "vscode";
import { scanTestCases } from "./scanTestCases";
import { CODE_BADGES } from "@builderforce/agent-tools/knowledge";
import { rootForPath } from "../knowledge/knowledgeRoots";
import { loadGraph, reviewRoot, workspaceFolders } from "../knowledge/knowledgeService";
import { assertHostMemoryResampled } from "../knowledge/hostMemoryLow";
import type { ComposerCommandExecutor } from "@seanhogg/builderforce-brain-embedded/composerCommands";
import type { ComposerCommandText, ComposerWorkspacePort } from "@builderforce/composer-commands";
import { clearedLint, scanLint } from "./scanLint";
import { lintFailureMessage } from "./scanLintMessage";
import { excludeGlob } from "../shared/ignoredCacheDir";

const active = new Set<string>();
const limit = 80;

async function coverageSummaries(root: string): Promise<string[]> {
  const pattern = new vscode.RelativePattern(vscode.Uri.file(root), "**/coverage-summary.json");
  const summaries = await vscode.workspace.findFiles(pattern, excludeGlob());
  const lines: string[] = [];
  for (const uri of summaries) {
    const name = path.relative(root, uri.fsPath);
    try {
      if ((await vscode.workspace.fs.stat(uri)).size > 16 * 1024 * 1024) throw Error();
      const { total } = JSON.parse(Buffer.from(await vscode.workspace.fs.readFile(uri)).toString("utf8"));
      const branches = total?.branches;
      if (!Number.isSafeInteger(branches?.total) || !Number.isSafeInteger(branches?.covered) ||
          branches.total < 0 || branches.covered < 0 || branches.covered > branches.total) throw Error();
      lines.push(vscode.l10n.t("{0} · covered branches {1}/{2}", name, branches.covered, branches.total));
    } catch {
      lines.push(vscode.l10n.t("Unavailable: {0}", name));
    }
  }
  return lines.length ? lines : [vscode.l10n.t("Branch coverage unavailable (no coverage-summary.json).")];
}

async function graphScan(secrets: vscode.SecretStorage, folder: string): Promise<string[]> {
  const root = rootForPath(folder, workspaceFolders());
  if (!root) throw Error(vscode.l10n.t("Unavailable: {0}", folder));
  await assertHostMemoryResampled("composer.scan");
  const review = reviewRoot(secrets, root, { history: false });
  const plan = await review.backgroundPlan();
  const report = await review.run({ plan, judgeFiles: 0, modelCalls: 0 });
  const graph = await loadGraph(secrets, root.rootId);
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
  return async () => {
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
      const configs = await vscode.workspace.findFiles(new vscode.RelativePattern(vscode.Uri.file(root),
        "**/{eslint.config.js,eslint.config.cjs,eslint.config.mjs,eslint.config.ts,eslint.config.cts,eslint.config.mts,.eslintrc,.eslintrc.js,.eslintrc.cjs,.eslintrc.json,.eslintrc.yml,.eslintrc.yaml}"), excludeGlob());
      const projects = [...new Set(configs.map(uri => path.dirname(uri.fsPath)))].sort();
      if (!projects.length) projects.push(root);
      let offerFix = false;
      for (const project of projects) {
        const excludes = projects.filter(other => other.startsWith(project + path.sep));
        const run = (fix = false) => scanLint(project, fix, excludes, root);
        const before = await run();
        let lint = before;
        const fixable = "files" in before && before.files.some(f => f.messages.some(m => m.fix));
        offerFix ||= fixable;
        if (fix && fixable) {
          const dirty = vscode.workspace.textDocuments.some(doc => doc.isDirty && vscode.workspace.getWorkspaceFolder(doc.uri)?.uri.fsPath === root);
          if (dirty) return { kind: "text", tone: "error", lines: [vscode.l10n.t("Save open changes before applying fixes.")] };
          const applied = await run(true);
          if ("error" in applied) lines.push(lintFailureMessage(applied.error, root, project));
          lint = await run();
          const cleared = clearedLint(before, lint);
          if (cleared !== undefined) lines.push(vscode.l10n.t("ESLint findings cleared on recheck: {0}", cleared));
        }
        if ("error" in lint) lines.push(lintFailureMessage(lint.error, root, project));
        else {
          const details: string[] = [];
          let count = 0;
          for (const file of lint.files) {
            count += file.messages.length;
            for (const m of file.messages.slice(0, limit - details.length)) {
              const detail = `${path.relative(root, file.filePath)}:${m.line ?? 1} · ${m.ruleId ?? "ESLint"} · ${m.message}`;
              details.push(m.fix ? vscode.l10n.t("Fix available · {0}", detail) : detail);
            }
          }
          lines.push(vscode.l10n.t("ESLint findings: {0}. Showing {1}.", count, details.length), ...details);
        }
      }
      try {
        lines.push(...await graphScan(secrets, root));
      } catch (err) {
        lines.push(vscode.l10n.t("Unavailable: {0}", `Visualizer · ${String(err)}`));
      }
      try {
        lines.push(...await coverageSummaries(root));
      } catch (err) {
        lines.push(vscode.l10n.t("Unavailable: {0}", `coverage-summary.json · ${String(err)}`));
      }
      return { kind: "text", tone: "info", lines,
        ...(!fix && offerFix ? { actions: [{ label: vscode.l10n.t("Apply available ESLint fixes and scan the folder again."), command: "/scan-fix" }] } : {}) };
    } finally {
      active.delete(root);
    }
  };
}
