/**
 * The host-neutral half of `/scan`'s ESLint step: the report's shape, how it is parsed and validated, how two reports
 * are compared (`clearedLint`), and the small argument helpers every host's runner needs. RUNNING ESLint is the host's
 * (VS Code: a child process; the web: the in-browser runtime's shell); what ESLint printed becomes a `LintScan` here, so
 * both hosts read it, compare it and word it identically (`scanReport.ts`).
 */

export interface LintMessage {
  ruleId: string | null;
  message: string;
  line?: number;
  /** A fix is available (ESLint prints the fix object; hosts may reduce it to a flag). */
  fix?: unknown;
  fatal?: boolean;
}

export interface LintFile {
  filePath: string;
  messages: LintMessage[];
}

/** Why a project's lint did not produce a report; worded for the person in `scanReport.ts`. */
export type LintFailure =
  | { kind: "missing" }
  | { kind: "timeout"; seconds: number }
  | { kind: "failed"; detail: string }
  | { kind: "json" };

/**
 * A project's report. `files` lists the findings (the scan's reduced formatter lists only files that have some, and stops
 * at the scan's cap); `total` and `fixable` are the TRUE counts over everything ESLint found — absent for ESLint's own
 * json report, where `files` is complete.
 */
export type LintReport = { files: LintFile[]; total?: number; fixable?: boolean };

export type LintScan = LintReport | { error: LintFailure };

/** What {@link clearedLint} compares: a report, or any failure (its payload is never read). `LintScan` assigns to it. */
export type LintComparable = { files: LintFile[]; total?: number } | { error: unknown };

/** The file names ESLint reads its configuration from: a folder holding one is an ESLint project. ONE list for every host. */
export const ESLINT_CONFIG_FILES: readonly string[] = [
  "eslint.config.js", "eslint.config.cjs", "eslint.config.mjs", "eslint.config.ts", "eslint.config.cts", "eslint.config.mts",
  ".eslintrc", ".eslintrc.js", ".eslintrc.cjs", ".eslintrc.json", ".eslintrc.yml", ".eslintrc.yaml",
];

/** Whether a (POSIX, project-relative) path is an ESLint configuration file, at any depth. */
export function isEslintConfigPath(path: string): boolean {
  return ESLINT_CONFIG_FILES.includes(path.slice(path.lastIndexOf("/") + 1));
}

/** How long one project's ESLint may run before it is stopped. */
export const LINT_TIMEOUT_MS = 300_000;
/** The most of a failure's output a reply quotes. */
export const MAX_FAILURE_DETAIL = 1200;

/** A failure's output as the reply quotes it: trimmed, and cut to {@link MAX_FAILURE_DETAIL} characters keeping the START. */
export function lintFailureDetail(output: string): string {
  return output.trim().slice(0, MAX_FAILURE_DETAIL);
}

/** The findings ESLint reported over everything it found: the true total when the report carries one, else the listed. */
export function lintTotal(report: LintReport): number {
  return report.total ?? report.files.reduce((sum, file) => sum + file.messages.length, 0);
}

/** Whether any finding has an available fix (the true flag when the report carries one). */
export function lintFixable(report: LintReport): boolean {
  return report.fixable ?? report.files.some((file) => file.messages.some((message) => message.fix));
}

/** A relative folder as an ESLint ignore glob: glob metacharacters in its name are escaped (`[id]`, `(group)`, `@scope`). */
export function ignoreGlobOf(relative: string): string {
  return relative.replace(/[[\](){}!*?+@]/g, "\\$&") + "/**";
}

/** The first ESLint release with `--concurrency`. */
const CONCURRENCY_MIN = [9, 34, 0] as const;

/** True when an ESLint of this `version` string knows `--concurrency` (>= 9.34.0); unparsable → false. */
export function supportsConcurrencyFlag(version: unknown): boolean {
  const match = typeof version === "string" ? /^(\d+)\.(\d+)\.(\d+)/.exec(version.trim()) : null;
  if (!match) return false;
  for (let i = 0; i < 3; i++) {
    const part = Number(match[i + 1]);
    if (part !== CONCURRENCY_MIN[i]) return part > CONCURRENCY_MIN[i]!;
  }
  return true;
}

/**
 * ESLint's JSON report (the `json` formatter, or the editor's reduced formatter) as a `LintScan`: an array of
 * `{ filePath, messages[] }` whose messages each have a `message`. Anything else is a `json` failure, never a clean report.
 */
export function parseLintReport(stdout: string): LintScan {
  const wellFormed = (files: unknown): files is LintFile[] => Array.isArray(files) && files.every((f) => typeof f?.filePath === "string" &&
    Array.isArray(f.messages) && f.messages.every((m: LintMessage) => typeof m?.message === "string"));
  try {
    const parsed: unknown = JSON.parse(stdout);
    if (wellFormed(parsed)) return { files: parsed };
    // The scan's reduced formatter (`scanFormatter.ts`): the capped findings and the true totals.
    const reduced = parsed as { files?: unknown; total?: unknown; fixable?: unknown } | null;
    if (reduced && !Array.isArray(reduced) && wellFormed(reduced.files) && typeof reduced.total === "number" && Number.isSafeInteger(reduced.total) && reduced.total >= 0) {
      return { files: reduced.files, total: reduced.total, fixable: reduced.fixable === true };
    }
    return { error: { kind: "json" } };
  } catch {
    return { error: { kind: "json" } };
  }
}

/**
 * How many findings a recheck cleared. Reports that carry true totals (the reduced formatter lists only files that
 * still have findings, so a fixed file is simply absent) compare totals; complete reports compare per file, rule and message.
 */
export function clearedFindings(before: LintComparable, after: LintComparable): number | undefined {
  if ("error" in before || "error" in after) return undefined;
  if (before.total !== undefined && after.total !== undefined) {
    // A file that now has a fatal error (ignored, deleted, unparsable) cannot demonstrate that anything cleared: leave it out of both sides.
    const fatal = new Set(after.files.filter((f) => f.messages.some((m) => m.fatal)).map((f) => f.filePath));
    const inFatal = (report: { files: LintFile[] }): number =>
      report.files.reduce((sum, file) => sum + (fatal.has(file.filePath) ? file.messages.length : 0), 0);
    return Math.max(0, (before.total - inFatal(before)) - (after.total - inFatal(after)));
  }
  return clearedLint(before, after);
}

/** Compare occurrence counts per file, rule and message. Line numbers move when fixes remove lines. */
export function clearedLint(before: LintComparable, after: LintComparable): number | undefined {
  if ("error" in before || "error" in after) return undefined;
  const counts = new Map<string, number>();
  // An ignored, deleted or unparsable file cannot demonstrate that a rule cleared.
  const comparable = new Set(after.files.filter((f) => !f.messages.some((m) => m.fatal)).map((f) => f.filePath));
  for (const [result, sign] of [[before, 1], [after, -1]] as const) {
    for (const file of result.files) {
      if (!comparable.has(file.filePath)) continue;
      for (const message of file.messages) {
        const key = JSON.stringify([file.filePath, message.ruleId, message.message]);
        counts.set(key, (counts.get(key) ?? 0) + sign);
      }
    }
  }
  return Array.from(counts.values()).reduce((sum, count) => sum + Math.max(0, count), 0);
}
