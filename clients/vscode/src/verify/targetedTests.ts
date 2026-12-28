/**
 * The test tier of the verifier (PRD 45 §4.4 targetedTests): for each changed
 * `x.ts(x)` the CO-LOCATED tests `x.test.ts(x)` / `x.spec.ts(x)` / `x.*.test.ts(x)`
 * (the last when the file system can list the directory) are found — a changed test
 * file is its own test — and
 * run with the package's own runner — `vitest run <files>` or `jest <files>`, read
 * from the package's `test` script. NEVER the full suite: a "test" evidence record
 * must prove the changed file's own tests ran, not that the package's whole suite
 * happened to pass.
 *
 * A changed file whose co-located test does not exist yields no test record — the
 * `outgoingGate`'s `newSourceNeedsTest` rule is what refuses a new source file
 * without a test; this tier never invents one.
 */

import * as path from "path";
import type { CheckRecord } from "./types";
import type { Argv } from "./execRunner";
import type { VerifyShellLike } from "./typecheck";
import { parsePackageScripts } from "@builderforce/agent-run";
import { commandRecord, DID_NOT_FINISH } from "@builderforce/agent-tools/run-guards";
import { toPosixPath } from "@builderforce/code/walk";

/** The file operations the tier needs — the real fs, or an in-memory fake in tests. */
export interface TestFileSystem {
  readFile(p: string): Promise<string | null>;
  exists(p: string): Promise<boolean>;
  /** The entry names in a directory — finds `x.<part>.test.ts`. Optional: without it only `x.test|spec.ts(x)` are found. */
  list?(dir: string): Promise<string[]>;
}

/**
 * The path semantics a run's file names use. The host passes the platform `path`;
 * a test passes `path.win32` to exercise Windows-style absolute paths on any OS
 * (vitest's CI runs on Linux, where a backslash path would otherwise be mangled).
 */
export interface TestPathImpl {
  dirname(p: string): string;
  basename(p: string): string;
  relative(from: string, to: string): string;
  join(...parts: string[]): string;
}

/** The one verify shell (`typecheck.ts`): an argument array, never a shell string. */
export type TestShell = VerifyShellLike;

const SOURCE_RE = /\.(ts|tsx|mts|cts)$/i;
/** A test run's budget; over it, the run is "unavailable", not "pass" (OD-3). */
export const TEST_TIMEOUT_MS = 120_000;

/** A test file itself: `x.test.ts`, `x.spec.tsx`, `x.mint.test.ts`, … */
const TEST_FILE_RE = /\.(test|spec)\.(ts|tsx|mts|cts)$/i;

/** "x.ts" → ["x.test.ts", "x.test.tsx", "x.spec.ts", "x.spec.tsx"] co-located candidates. */
export function coLocatedTestNames(absPath: string, p: TestPathImpl = path): string[] {
  const dir = p.dirname(absPath);
  const base = p.basename(absPath);
  const m = /^(.+)\.(ts|tsx|mts|cts)$/i.exec(base);
  if (!m) return [];
  const stem = m[1];
  return ["test.ts", "test.tsx", "spec.ts", "spec.tsx"].map((ext) => p.join(dir, `${stem}.${ext}`));
}

/**
 * The tests that prove one changed file: a changed TEST file is its own test; a source
 * `x.ts` has `x.test.ts(x)` / `x.spec.ts(x)` and, when the directory can be listed, every
 * `x.<part>.test.ts(x)` beside it (`session.mint.test.ts` tests `session.ts`).
 */
export async function testsFor(absPath: string, fs: TestFileSystem, pathImpl: TestPathImpl = path): Promise<string[]> {
  if (TEST_FILE_RE.test(absPath)) return (await fs.exists(absPath)) ? [absPath] : [];
  const found: string[] = [];
  for (const candidate of coLocatedTestNames(absPath, pathImpl)) if (await fs.exists(candidate)) found.push(candidate);
  const m = /^(.+)\.(ts|tsx|mts|cts)$/i.exec(pathImpl.basename(absPath));
  if (m && fs.list) {
    const dir = pathImpl.dirname(absPath);
    const prefix = `${m[1]}.`.toLowerCase();
    const names = await fs.list(dir).catch(() => [] as string[]);
    for (const name of names) {
      const full = pathImpl.join(dir, name);
      if (name.toLowerCase().startsWith(prefix) && TEST_FILE_RE.test(name) && !found.includes(full)) found.push(full);
    }
  }
  return found;
}

/** Which runner the package's `test` script names ("vitest" → vitest, else jest). */
function runnerFromTestScript(testScript: string): "vitest" | "jest" {
  return /\bvitest\b/.test(testScript) ? "vitest" : "jest";
}

/**
 * The package runner command for ONLY these test files. Through `npx --no-install`: the runner
 * lives in the package's `node_modules/.bin`, which is not on the shell's PATH (a bare
 * `vitest` / `jest` cannot start), and `--no-install` never downloads one. An argument
 * array: the file paths are never interpolated into a shell string.
 */
export function targetedTestCommand(runner: "vitest" | "jest", files: readonly string[]): Argv {
  return runner === "vitest" ? ["npx", "--no-install", "vitest", "run", ...files] : ["npx", "--no-install", "jest", ...files];
}

/** Resolve ownership once per verification, bounded by the workspace root. */
export async function groupByPackage(files: readonly string[], root: string, fs: TestFileSystem, p: TestPathImpl = path) {
  const groups = new Map<string, string[]>();
  const seen = new Map<string, boolean>();
  for (const file of files) {
    let dir = p.dirname(file);
    for (let i = 0; i < 32; i++) {
      if (!seen.has(dir)) seen.set(dir, await fs.exists(p.join(dir, "package.json")));
      if (seen.get(dir)) {
        const group = groups.get(dir) ?? [];
        group.push(file);
        groups.set(dir, group);
        break;
      }
      const parent = p.dirname(dir);
      if (parent === dir || dir === root) break;
      dir = parent;
    }
  }
  return groups;
}

/** Keep the exact association between the inputs and the tests actually selected. */
export async function packageTests(
  pkg: string, files: readonly string[], fs: TestFileSystem, shell: TestShell,
  remaining: () => number, now: () => number, p: TestPathImpl = path,
): Promise<{ covered: string[]; record: CheckRecord } | null> {
  const script = parsePackageScripts(await fs.readFile(p.join(pkg, "package.json")))?.test;
  if (!script?.trim()) return null;

  const tests = new Set<string>();
  const covered: string[] = [];
  for (const file of files) {
    if (!SOURCE_RE.test(file)) continue;
    const selected = await testsFor(file, fs, p);
    if (selected.length) covered.push(file);
    for (const test of selected) tests.add(toPosixPath(p.relative(pkg, test)));
  }
  if (!tests.size) return null;
  const command = targetedTestCommand(runnerFromTestScript(script), [...tests]);
  const timeout = remaining();
  const result = timeout > 0 ? await shell.runFor(command, timeout) : { exitCode: DID_NOT_FINISH };
  return { covered, record: commandRecord("test", command.join(" "), result, now()) };
}

/** One targeted test invocation per owning package. */
export async function targetedTestRecords(
  absPaths: readonly string[],
  cwd: string,
  fs: TestFileSystem,
  shell: TestShell,
  opts?: { now?: () => number; timeoutMs?: number; pathImpl?: TestPathImpl },
): Promise<CheckRecord[]> {
  const groups = await groupByPackage(absPaths.filter(file => SOURCE_RE.test(file)), cwd, fs, opts?.pathImpl);
  const records: CheckRecord[] = [];
  for (const [pkg, files] of groups) {
    const result = await packageTests(pkg, files, fs, shell, () => opts?.timeoutMs ?? TEST_TIMEOUT_MS, opts?.now ?? Date.now, opts?.pathImpl);
    if (result) records.push(result.record);
  }
  return records;
}
