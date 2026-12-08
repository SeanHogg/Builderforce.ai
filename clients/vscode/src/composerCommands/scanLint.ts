import { execFile } from "node:child_process";
import { access, readFile } from "node:fs/promises";
import * as path from "node:path";
import { consoleNodePath, needsRunAsNode } from "../process/consoleNode";
import { CACHE_DIR, ensureIgnoredCacheDir } from "../shared/ignoredCacheDir";

interface LintFile {
  filePath: string;
  messages: { ruleId: string | null; message: string; line?: number; fix?: unknown; fatal?: boolean }[];
}

/** Why a project's lint did not produce a report; worded for the person in `scanLintMessage.ts`. */
export type LintFailure =
  | { kind: "missing" }
  | { kind: "timeout"; seconds: number }
  | { kind: "failed"; detail: string }
  | { kind: "json" };

export type LintScan = { files: LintFile[] } | { error: LintFailure };

/** What {@link clearedLint} compares: a report, or any failure (its payload is never read). `LintScan` assigns to it. */
export type LintComparable = { files: LintFile[] } | { error: unknown };

/** How long one project's ESLint may run before it is stopped. */
export const LINT_TIMEOUT_MS = 300_000;
/** The most JSON one project's ESLint may print. */
const MAX_OUTPUT_BYTES = 64 * 1024 * 1024;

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

/** The resolved ESLint's own version; undefined when its package.json cannot be read (the flag is then simply omitted). */
async function eslintVersion(cli: string): Promise<string | undefined> {
  try {
    const pkg: unknown = JSON.parse(await readFile(path.join(path.dirname(cli), "..", "package.json"), "utf8"));
    const version = (pkg as { version?: unknown } | null)?.version;
    return typeof version === "string" ? version : undefined;
  } catch {
    return undefined;
  }
}

/**
 * `--cache` arguments with one cache file per project under the ignored cache folder. A cache folder that cannot be
 * made falls back to NO cache: the lint still runs, only slower.
 */
async function cacheArgs(project: string): Promise<string[]> {
  try {
    const dir = await ensureIgnoredCacheDir(project, "eslint");
    return ["--cache", "--cache-strategy", "content", "--cache-location", path.join(dir, ".eslintcache")];
  } catch {
    return [];
  }
}

interface ExecFailure { code?: unknown; killed?: boolean; signal?: string | null; stdout?: string; stderr?: string; message: string }

function run(exe: string, args: string[], options: Parameters<typeof execFile>[2]): Promise<{ stdout: string } | { failure: ExecFailure }> {
  return new Promise(resolve => {
    execFile(exe, args, options, (error, stdout, stderr) => {
      if (!error) resolve({ stdout: String(stdout) });
      else resolve({ failure: Object.assign(error, { stdout: String(stdout ?? ""), stderr: String(stderr ?? "") }) as ExecFailure });
    });
  });
}

/** Map a failed ESLint process to a typed failure. A report with violations (exit 1 plus stdout) is not one. */
function failureOf(failure: ExecFailure): LintFailure {
  // Node kills the child on overflow too (killed = true): check the code first so it is not reported as a timeout.
  if (failure.code === "ERR_CHILD_PROCESS_STDIO_MAXBUFFER") return { kind: "failed", detail: `ESLint output exceeded ${MAX_OUTPUT_BYTES / 1024 / 1024} MB` };
  if (failure.killed === true || failure.signal) return { kind: "timeout", seconds: LINT_TIMEOUT_MS / 1000 };
  const stderr = failure.stderr?.trim();
  const reason = stderr || (typeof failure.code === "number" ? `exit code ${failure.code}` : String(failure.code ?? failure.message));
  return { kind: "failed", detail: reason.slice(0, 1200) };
}

export async function scanLint(root: string, fix = false, excludes: readonly string[] = [], workspace = root): Promise<LintScan> {
  let current = root;
  let cli: string;
  for (;;) {
    cli = path.join(current, "node_modules", "eslint", "bin", "eslint.js");
    try {
      await access(cli);
      break;
    } catch {
      if (current === workspace || path.dirname(current) === current) return { error: { kind: "missing" } };
      current = path.dirname(current);
    }
  }
  const exe = consoleNodePath();
  const args = [cli, ".", "--format", "json",
    "--ignore-pattern", `${CACHE_DIR[0]}/**`,
    ...excludes.flatMap(dir => ["--ignore-pattern", ignoreGlobOf(path.relative(root, dir).split(path.sep).join("/"))]),
    ...await cacheArgs(root),
    ...(supportsConcurrencyFlag(await eslintVersion(cli)) ? ["--concurrency", "auto"] : []),
    ...(fix ? ["--fix"] : [])];
  const result = await run(exe, args, {
    cwd: root, windowsHide: true, encoding: "utf8", timeout: LINT_TIMEOUT_MS, maxBuffer: MAX_OUTPUT_BYTES,
    env: needsRunAsNode(exe) ? { ...process.env, ELECTRON_RUN_AS_NODE: "1" } : process.env,
  });
  let stdout: string;
  if ("stdout" in result) stdout = result.stdout;
  else {
    // ESLint returns 1 when the report contains violations, 2 for configuration/runtime failures.
    const { failure } = result;
    if (failure.code !== 1 || !failure.stdout || failure.killed === true || failure.signal) return { error: failureOf(failure) };
    stdout = failure.stdout;
  }
  try {
    const parsed: unknown = JSON.parse(stdout);
    if (!Array.isArray(parsed) || !parsed.every(f => typeof f?.filePath === "string" &&
      Array.isArray(f.messages) && f.messages.every((m: LintFile["messages"][number]) => typeof m?.message === "string"))) {
      return { error: { kind: "json" } };
    }
    // Drop source text and fix replacements before collecting the next package's results.
    const files: LintFile[] = parsed.map(({ filePath, messages }: LintFile) => ({
      filePath, messages: messages.map(({ ruleId, message, line, fix, fatal }) => ({
        ruleId, message, line, fix: !!fix, fatal,
      })),
    }));
    return { files };
  } catch {
    return { error: { kind: "json" } };
  }
}

/** Compare occurrence counts per file, rule and message. Line numbers move when fixes remove lines. */
export function clearedLint(before: LintComparable, after: LintComparable): number | undefined {
  if ("error" in before || "error" in after) return undefined;
  const counts = new Map<string, number>();
  // An ignored, deleted or unparsable file cannot demonstrate that a rule cleared.
  const comparable = new Set(after.files.filter(f => !f.messages.some(m => m.fatal)).map(f => f.filePath));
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
