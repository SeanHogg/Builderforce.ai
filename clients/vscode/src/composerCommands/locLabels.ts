import * as vscode from "vscode";

/** Every sentence `/loc` shows (`loc.ts`), in the editor's language. Numbers arrive already formatted. */
export interface LocLabels {
  /** The `/help` description of `/loc`. */
  locDescription: string;
  locFailed(error: string): string;
  locTotals(code: string, tests: string, godFiles: string, files: string): string;
  locTruncated(files: string): string;
  locSkipped(count: string): string;
  locLargest: string;
  locByFolder: string;
  locBaseline(measuredAt: string, commit: string): string;
  locDelta(code: string, percent: string, tests: string, godFiles: string): string;
}

export function locLabels(): LocLabels {
  const t = vscode.l10n.t;
  return {
    locDescription: t("Measure the code without a model: code lines, test lines, files over 400 lines, the largest files and a table by folder. /loc <path> measures one folder."),
    locFailed: (error) => t("The code could not be measured: {0}", error),
    locTotals: (code, tests, godFiles, files) => t("Code: {0} lines · Tests: {1} lines · Files over 400 lines: {2} · Files measured: {3}", code, tests, godFiles, files),
    locTruncated: (files) => t("Only the first {0} files were measured. Run /loc on a smaller folder for a complete count.", files),
    locSkipped: (count) => t("{0} files could not be read and are not counted.", count),
    locLargest: t("Largest files (lines):"),
    locByFolder: t("By folder (code lines, test lines):"),
    locBaseline: (measuredAt, commit) => t("Since the baseline of {0} (commit {1}):", measuredAt, commit),
    locDelta: (code, percent, tests, godFiles) => t("Code {0} lines ({1}) · Tests {2} lines · Files over 400 lines {3}", code, percent, tests, godFiles),
  };
}
