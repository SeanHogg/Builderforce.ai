import { execFile } from "node:child_process";
import { access, readFile, writeFile } from "node:fs/promises";
import * as path from "node:path";
import { consoleNodePath, needsRunAsNode } from "../process/consoleNode";
import { CACHE_DIR, ensureIgnoredCacheDir } from "../shared/ignoredCacheDir";
import {
  ignoreGlobOf, lintFailureDetail, LINT_TIMEOUT_MS, parseLintReport, SCAN_FORMATTER_FILE, SCAN_FORMATTER_SOURCE, supportsConcurrencyFlag,
  type LintFailure, type LintScan,
} from "@builderforce/composer-commands";

/** The most JSON one project's ESLint may print. */
const MAX_OUTPUT_BYTES = 64 * 1024 * 1024;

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
  return { kind: "failed", detail: lintFailureDetail(reason) };
}

/**
 * The shared reduced formatter (`composer-commands` `SCAN_FORMATTER_SOURCE`), written ONCE under the WORKSPACE root's ignored
 * cache folder (`SCAN_SCRATCH_DIR`, the folder the web writes it to as well), not per nested project; left alone when it is
 * already there with the same content.
 */
async function writeFormatter(workspace: string): Promise<string> {
  const file = path.join(await ensureIgnoredCacheDir(workspace, "eslint"), SCAN_FORMATTER_FILE);
  if (await readFile(file, "utf8").catch(() => undefined) !== SCAN_FORMATTER_SOURCE) await writeFile(file, SCAN_FORMATTER_SOURCE, "utf8");
  return file;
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
  let formatter: string;
  try {
    formatter = await writeFormatter(workspace);
  } catch (error) {
    return { error: { kind: "failed", detail: lintFailureDetail(`the scan's report formatter could not be written: ${String(error)}`) } };
  }
  const args = [cli, ".", "--format", formatter,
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
  return parseLintReport(stdout);
}
