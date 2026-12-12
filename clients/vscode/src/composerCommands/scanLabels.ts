import * as vscode from "vscode";
import type { ScanText } from "@builderforce/composer-commands";

/** `/scan`'s sentences in the editor's language: the composer-commands package shapes the reply, this words it. */
export function scanText(): ScanText {
  const t = vscode.l10n.t;
  return {
    eslintMissing: where => t("ESLint is not installed for {0}.", where),
    eslintTimeout: (where, seconds) => t("ESLint did not finish within {1} s in {0}.", where, seconds),
    eslintFailed: (where, detail) => t("ESLint failed in {0}: {1}", where, detail),
    eslintJson: where => t("ESLint output from {0} could not be read.", where),
    eslintCleared: count => t("ESLint findings cleared on recheck: {0}", count),
    eslintFindings: (count, shown) => t("ESLint findings: {0}. Showing {1}.", count, shown),
    fixAvailable: detail => t("Fix available · {0}", detail),
    saveFirst: t("Save open changes before applying fixes."),
    fixAction: t("Apply available ESLint fixes and scan the folder again."),
    unavailable: what => t("Unavailable: {0}", what),
    coverageBranches: (name, covered, total) => t("{0} · covered branches {1}/{2}", name, covered, total),
    coverageNone: t("Branch coverage unavailable (no coverage-summary.json)."),
    stopped: t("The scan was stopped before it finished."),
  };
}
