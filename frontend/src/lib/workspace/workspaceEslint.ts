/**
 * Run ESLint for one project of a WEB workspace, in the in-browser runtime (`@/lib/browserRuntime/workspaceShell`, the
 * same shell `/launch`'s preview and the Brain's `run_command` use), and hand back the shared `LintScan`
 * (`@builderforce/composer-commands`) — so `/scan` words, compares and caps what ESLint found exactly as the editor does.
 *
 * The runtime's shell keeps only the TAIL of a command's output (16,000 characters), so ESLint runs with the shared reduced
 * formatter (`SCAN_FORMATTER_SOURCE`, written into the runtime at {@link SCAN_FORMATTER_PATH}): one short line that carries the capped
 * findings and the true totals, whatever the project's size.
 *
 * What the page can run is what the workspace has installed: ESLint is found in `node_modules` of the project or of a
 * parent folder (the walk-up the editor does). `missing` is said ONLY when no report was read AND the shell says ESLint is
 * not there (exit 127, or node cannot find the eslint module) — never from what a report contains.
 */
import type { ShellCapability, ShellResult } from '@builderforce/agent-tools';
import { ignoreGlobOf, LINT_TIMEOUT_MS, lintFailureDetail, parseLintReport, SCAN_FORMATTER_PATH, SCAN_SCRATCH_DIR, type LintScan } from '@builderforce/composer-commands';

// Where the shared formatter lives in the runtime: the SAME scratch folder the editor uses (a generated path: never saved back).
export { SCAN_FORMATTER_PATH };

const ESLINT_BIN = 'node_modules/eslint/bin/eslint.js';
/**
 * What node says when the ESLint it was pointed at is not there: the package itself or its binary — NOT a plugin or config
 * package whose name merely contains "eslint" (`eslint-plugin-react`, `@eslint/js`), which is a failure to name, not "not installed".
 */
const MODULE_MISSING = /Cannot find module '(?:eslint|[^'\n]*[\\/]eslint[\\/]bin[\\/]eslint\.js)'/;
const COMMAND_NOT_FOUND = 127;

const segments = (project: string): string[] => project.split('/').filter((part) => part !== '' && part !== '.');
const shellQuote = (value: string): string => `'${value.replace(/'/g, `'\\''`)}'`;

/** The command that runs the ESLint found `up` folders above the project's own. */
export function eslintCommand({ up, fix, excludes }: { up: number; fix: boolean; excludes: readonly string[] }): string {
  return [
    'node', `${'../'.repeat(up)}${ESLINT_BIN}`, '.', '--format', `/${SCAN_FORMATTER_PATH}`,
    '--ignore-pattern', shellQuote(`${SCAN_SCRATCH_DIR}/**`),
    ...excludes.flatMap((dir) => ['--ignore-pattern', shellQuote(ignoreGlobOf(dir))]),
    ...(fix ? ['--fix'] : []),
  ].join(' ');
}

/** The last output line that is the formatter's report (one JSON object); a warning printed before it is skipped. */
function reportLine(stdout: string): string | undefined {
  return stdout.split('\n').map((line) => line.trim()).reverse().find((line) => line.startsWith('{') && line.endsWith('}'));
}

/** ESLint is not there: the shell could not run `node` (127), or node could not find the eslint module. Asked only of a run that printed NO report. */
const isMissing = (result: ShellResult): boolean =>
  result.exitCode === COMMAND_NOT_FOUND || MODULE_MISSING.test(`${result.stdout ?? ''}\n${result.error ?? ''}`);

function failureOf(result: ShellResult): LintScan {
  if (result.code === 'timeout') return { error: { kind: 'timeout', seconds: LINT_TIMEOUT_MS / 1000 } };
  return { error: { kind: 'failed', detail: lintFailureDetail(result.stdout?.trim() || result.error || '') } };
}

export interface EslintRunnerDeps {
  shell: ShellCapability;
  /** Stops the run (the shell kills the process tree). */
  signal?: AbortSignal;
}

/**
 * `run(project, fix, excludes)`: ESLint over one project (a workspace-relative folder, `.` for the root), ignoring
 * the nested projects `excludes` (relative to it) — each has its own run.
 */
export function eslintRunner({ shell, signal }: EslintRunnerDeps): (project: string, fix: boolean, excludes: readonly string[]) => Promise<LintScan> {
  return async (project, fix, excludes) => {
    const depth = segments(project).length;
    const cwd = depth === 0 ? undefined : segments(project).join('/');
    for (let up = 0; up <= depth; up += 1) {
      const result = await shell.run(eslintCommand({ up, fix, excludes }), { ...(cwd ? { cwd } : {}), ...(signal ? { signal } : {}) });
      const line = reportLine(result.stdout ?? '');
      const report = line === undefined ? undefined : parseLintReport(line);
      if (report && 'files' in report) return report;
      if (result.aborted === true || result.code === 'timeout') return failureOf(result);
      // A line that is not a report is `json`; no line at all is `missing` only when the shell says ESLint is not there.
      if (report) return report;
      if (!isMissing(result)) return failureOf(result);
    }
    return { error: { kind: 'missing' } };
  };
}
