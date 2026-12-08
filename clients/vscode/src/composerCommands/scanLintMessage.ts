import * as path from "node:path";
import * as vscode from "vscode";
import type { LintFailure } from "./scanLint";

/** The project folder as the person sees it: relative to the scanned workspace folder; the folder itself by its own name. */
export function projectLabel(workspace: string, project: string): string {
  return path.relative(workspace, project).split(path.sep).join("/") || path.basename(workspace) || ".";
}

/** The ONE place a lint failure becomes a sentence; every kind names the project it happened in. */
export function lintFailureMessage(failure: LintFailure, workspace: string, project: string): string {
  const where = projectLabel(workspace, project);
  switch (failure.kind) {
    case "missing": return vscode.l10n.t("ESLint is not installed for {0}.", where);
    case "timeout": return vscode.l10n.t("ESLint did not finish within {1} s in {0}.", where, failure.seconds);
    case "failed": return vscode.l10n.t("ESLint failed in {0}: {1}", where, failure.detail);
    case "json": return vscode.l10n.t("ESLint output from {0} could not be read.", where);
  }
}
