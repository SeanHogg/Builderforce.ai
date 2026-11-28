/**
 * Where a project's tests can be run to record traces: the package folders under a reviewed root that have a real
 * `scripts.test`, each with the runner it uses, its package manager and (vitest) the config it already has. Pure over a
 * small file-system port, so it is tested without an editor or a disk.
 */

import { dirname, join, relative } from "node:path";
import { isIndexedDirName } from "@seanhogg/builderforce-code/walk";

export type TraceRunner = "vitest" | "jest" | "node";
export type TracePackageManager = "npm" | "pnpm" | "yarn" | "bun";

export interface TraceTarget {
  /** Absolute folder of the package. */
  dir: string;
  /** The folder relative to the root ("" for the root itself), with `/` separators. */
  rel: string;
  runner: TraceRunner;
  packageManager: TracePackageManager;
  /** The package's own vitest (or vite) config, when it has one. */
  vitestConfig: string | null;
  /** The `test` script as written: vitest runs through it, so the user's own flags and environment setup stay. */
  testScript: string;
}

/** What target detection reads. */
export interface TraceTargetsFs {
  /** The entries of a folder; a folder that cannot be listed is empty. */
  readDir(path: string): Promise<{ name: string; dir: boolean }[]>;
  /** A file's text; null when it is not there. */
  readText(path: string): Promise<string | null>;
}

/** How deep under the root a package is looked for (the root is depth 0). */
export const TARGET_MAX_DEPTH = 3;

const LOCKFILES: readonly (readonly [string, TracePackageManager])[] = [
  ["pnpm-lock.yaml", "pnpm"], ["yarn.lock", "yarn"], ["bun.lock", "bun"], ["bun.lockb", "bun"], ["package-lock.json", "npm"],
];

const VITEST_CONFIGS = ["vitest", "vite"].flatMap((base) => ["ts", "mts", "cts", "js", "mjs", "cjs"].map((ext) => `${base}.config.${ext}`));

/** npm's placeholder script, which is not a test. */
const isRealTest = (script: unknown): script is string => typeof script === "string" && script.trim() !== "" && !/no test specified/i.test(script);

interface PackageJson { scripts?: Record<string, unknown>; dependencies?: Record<string, unknown>; devDependencies?: Record<string, unknown> }

/** Where a package.json that cannot be parsed is reported (a log line); such a folder is not a target. */
export type TargetReport = (what: string, error: unknown) => void;

async function readPackage(fs: TraceTargetsFs, dir: string, report: TargetReport | undefined): Promise<PackageJson | null> {
  const text = await fs.readText(join(dir, "package.json"));
  if (text === null) return null;
  try {
    const parsed: unknown = JSON.parse(text);
    return parsed && typeof parsed === "object" ? (parsed as PackageJson) : null;
  } catch (error) {
    report?.(`trace targets: ${join(dir, "package.json")} is not valid JSON`, error);
    return null;
  }
}

/**
 * The runner a package's `test` script uses. vitest ONLY when the script itself invokes it (so the script runs as the user
 * wrote it); `react-scripts test` and `craco test` are jest; a package that merely depends on jest is jest.
 */
export function runnerOf(pkg: PackageJson, testScript: string): TraceRunner {
  if (/\bvitest\b/.test(testScript)) return "vitest";
  if (/\bjest\b/.test(testScript) || /\b(?:react-scripts|craco)\s+test\b/.test(testScript)) return "jest";
  const deps = { ...pkg.dependencies, ...pkg.devDependencies };
  if ("jest" in deps) return "jest";
  return "node";
}

/** The `--config X` / `-c X` a vitest script already passes (X unquoted, as written); null when it passes none. */
export function scriptConfigOf(testScript: string): string | null {
  const m = /(?:^|\s)(?:--config|-c)(?:=|\s+)("[^"]+"|'[^']+'|\S+)/.exec(testScript);
  return m?.[1] ? m[1].replace(/^(["'])(.*)\1$/, "$2") : null;
}

/** `testScript` with the config it passes (`--config X` / `-c X` / `--config=X`) replaced by `config` (quoted); unchanged when it passes none. */
export function withScriptConfig(testScript: string, config: string): string {
  return testScript.replace(/(^|\s)(--config|-c)(=|\s+)("[^"]+"|'[^']+'|\S+)/, (_all, lead: string, flag: string, sep: string) => `${lead}${flag}${sep}"${config}"`);
}

/** The package manager of the nearest lockfile, walking up from `dir` to `root`; npm when there is none. */
async function packageManagerOf(fs: TraceTargetsFs, root: string, dir: string): Promise<TracePackageManager> {
  for (let at = dir; ; at = dirname(at)) {
    for (const [file, manager] of LOCKFILES) if ((await fs.readText(join(at, file))) !== null) return manager;
    if (at === root || dirname(at) === at) return "npm";
  }
}

async function vitestConfigOf(fs: TraceTargetsFs, dir: string): Promise<string | null> {
  for (const name of VITEST_CONFIGS) if ((await fs.readText(join(dir, name))) !== null) return join(dir, name);
  return null;
}

const relOf = (root: string, dir: string): string => relative(root, dir).replace(/\\/g, "/");
const depthOf = (rel: string): number => (rel === "" ? 0 : rel.split("/").length);

/** The runnable test packages under `root`, shallowest first, then by path. */
export async function findTraceTargets(fs: TraceTargetsFs, root: string, report?: TargetReport): Promise<TraceTarget[]> {
  const found: TraceTarget[] = [];
  const visit = async (dir: string, depth: number): Promise<void> => {
    let entries: { name: string; dir: boolean }[] = [];
    try {
      const pkg = await readPackage(fs, dir, report);
      const script = pkg?.scripts?.test;
      if (pkg && isRealTest(script)) {
        found.push({
          dir, rel: relOf(root, dir), runner: runnerOf(pkg, script), testScript: script,
          packageManager: await packageManagerOf(fs, root, dir), vitestConfig: await vitestConfigOf(fs, dir),
        });
      }
      if (depth < TARGET_MAX_DEPTH) entries = await fs.readDir(dir);
    } catch (error) {
      // A folder that cannot be read (access, I/O) is reported once and skipped, with what is under it; the rest are still found.
      report?.(`trace targets: ${dir} cannot be read`, error);
      return;
    }
    for (const entry of entries) {
      if (entry.dir && isIndexedDirName(entry.name)) await visit(join(dir, entry.name), depth + 1);
    }
  };
  await visit(root, 0);
  return found.sort((a, b) => depthOf(a.rel) - depthOf(b.rel) || a.rel.localeCompare(b.rel));
}
