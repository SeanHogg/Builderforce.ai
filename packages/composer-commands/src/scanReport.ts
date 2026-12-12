/**
 * `/scan`'s result shaping, shared by every host: the ESLint step over each project (`lintProjectsLines`, with `--fix`
 * and the recheck that proves what cleared), the failure sentences, and the branch-coverage lines. Hosts supply HOW to
 * run ESLint and the sentences (`ScanText`); the order, the caps and the wording slots are one implementation.
 */
import { clearedFindings, lintFixable, lintTotal, type LintFailure, type LintScan } from "./scanLint";

/** How many finding lines a reply lists before it says the list is partial. */
export const SCAN_LIMIT = 80;

/** Every sentence `/scan` words through a host's language. */
export interface ScanText {
  eslintMissing(where: string): string;
  eslintTimeout(where: string, seconds: number): string;
  eslintFailed(where: string, detail: string): string;
  eslintJson(where: string): string;
  eslintCleared(count: number): string;
  eslintFindings(count: number, shown: number): string;
  fixAvailable(detail: string): string;
  /** Edits are open and unsaved: `/scan-fix` would overwrite them. */
  saveFirst: string;
  /** The label of the action that runs `/scan-fix`. */
  fixAction: string;
  /** A part of the scan could not run: what, and why (`Visualizer · …`). */
  unavailable(what: string): string;
  coverageBranches(name: string, covered: number, total: number): string;
  coverageNone: string;
  /** The scan was cancelled (the surface went away) before every project ran. */
  stopped: string;
}

/** The ONE place a lint failure becomes a sentence; every kind names the project it happened in. */
export function lintFailureText(text: ScanText, failure: LintFailure, where: string): string {
  switch (failure.kind) {
    case "missing": return text.eslintMissing(where);
    case "timeout": return text.eslintTimeout(where, failure.seconds);
    case "failed": return text.eslintFailed(where, failure.detail);
    case "json": return text.eslintJson(where);
  }
}

export interface LintProjectsDeps {
  text: ScanText;
  /** The folders to lint (each with its own ESLint config), in order. */
  projects: readonly string[];
  /** `/scan-fix`: apply the available fixes, then recheck. */
  fix: boolean;
  /** Run ESLint in one project; `fix` applies fixes. A failure is a value (`{ error }`), never a throw. */
  run(project: string, fix: boolean): Promise<LintScan>;
  /** The project as the person sees it. */
  where(project: string): string;
  /** A reported file path as the person sees it (relative to the scanned folder). */
  relative(filePath: string): string;
  /** Open edits in the scanned folder that fixes would overwrite. */
  hasUnsavedChanges(): boolean | Promise<boolean>;
  limit?: number;
  /** Cancels the scan: no further project runs once it is aborted, and the result says it was stopped. */
  signal?: AbortSignal;
}

export interface LintProjectsResult {
  lines: string[];
  /** A fix is available and was not applied: the reply offers `/scan-fix`. */
  offerFix: boolean;
  /** `/scan-fix` was refused (unsaved edits): this sentence is the whole reply. */
  refused?: string;
}

/** ESLint over every project: findings (capped), and with `fix` the repair and what a recheck shows cleared. */
export async function lintProjectsLines(deps: LintProjectsDeps): Promise<LintProjectsResult> {
  const { text, fix } = deps;
  const limit = deps.limit ?? SCAN_LIMIT;
  const lines: string[] = [];
  let offerFix = false;
  const stopped = (): LintProjectsResult => ({ lines: [...lines, text.stopped], offerFix: false });
  for (const project of deps.projects) {
    if (deps.signal?.aborted) return stopped();
    const where = deps.where(project);
    const before = await deps.run(project, false);
    if (deps.signal?.aborted) return stopped();
    let lint = before;
    const fixable = "files" in before && lintFixable(before);
    offerFix ||= fixable;
    if (fix && fixable) {
      if (await deps.hasUnsavedChanges()) return { lines, offerFix, refused: text.saveFirst };
      const applied = await deps.run(project, true);
      if (deps.signal?.aborted) return stopped();
      if ("error" in applied) lines.push(lintFailureText(text, applied.error, where));
      lint = await deps.run(project, false);
      if (deps.signal?.aborted) return stopped();
      const cleared = clearedFindings(before, lint);
      if (cleared !== undefined) lines.push(text.eslintCleared(cleared));
    }
    if ("error" in lint) {
      lines.push(lintFailureText(text, lint.error, where));
      continue;
    }
    const details: string[] = [];
    // The count is the TRUE total (the reduced report lists only the first findings); the lines are what it lists.
    const count = lintTotal(lint);
    for (const file of lint.files) {
      for (const m of file.messages.slice(0, limit - details.length)) {
        const detail = `${deps.relative(file.filePath)}:${m.line ?? 1} · ${m.ruleId ?? "ESLint"} · ${m.message}`;
        details.push(m.fix ? text.fixAvailable(detail) : detail);
      }
    }
    lines.push(text.eslintFindings(count, details.length), ...details);
  }
  return { lines, offerFix: offerFix && !fix };
}

/** The largest `coverage-summary.json` a scan reads. */
export const MAX_COVERAGE_SUMMARY_BYTES = 16 * 1024 * 1024;

/**
 * One `coverage-summary.json` as a line: its covered/total branches, or `Unavailable: <name>` when it is too large,
 * unreadable, or not a summary with sane branch counts.
 */
export function coverageSummaryLine(text: ScanText, name: string, raw: string | undefined): string {
  try {
    // Bytes, not characters: the limit is the file's size on disk.
    if (raw === undefined || new TextEncoder().encode(raw).length > MAX_COVERAGE_SUMMARY_BYTES) throw Error();
    const branches = (JSON.parse(raw) as { total?: { branches?: { total?: unknown; covered?: unknown } } }).total?.branches;
    const total = branches?.total;
    const covered = branches?.covered;
    if (typeof total !== "number" || typeof covered !== "number" || !Number.isSafeInteger(total) || !Number.isSafeInteger(covered) ||
        total < 0 || covered < 0 || covered > total) throw Error();
    return text.coverageBranches(name, covered, total);
  } catch {
    return text.unavailable(name);
  }
}

/** Every summary's line, or the one "no coverage-summary.json" line when there are none. */
export function coverageSummaryLines(text: ScanText, summaries: ReadonlyArray<{ name: string; raw: string | undefined }>): string[] {
  return summaries.length > 0 ? summaries.map((s) => coverageSummaryLine(text, s.name, s.raw)) : [text.coverageNone];
}
