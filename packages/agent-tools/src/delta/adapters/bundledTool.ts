/**
 * delta/adapters/bundledTool.ts — THE launcher of the three pinned analyzers (the in-house import graph, jscpd, knip; PRD 41 A3),
 * for the run delta (one side's tree) and for `analyze_codebase` (the current tree, through a shell-backed exec). The pinned
 * invocation is `ANALYZERS` (`analyzerSpecs.ts`), its artifacts redirected to a scratch directory instead of the tree.
 *
 * The launcher knows no tool by name: what is special to one tool (its config file, report file, arguments, report shape,
 * working directory) is a {@link BundledOptions} its own adapter provides (`importGraph.ts`, `jscpd.ts`, `knip.ts`).
 * Never `npm exec` unless a caller asks for the fallback (`npmExec`, and only on a host that bundles nothing): a tool the host
 * has no entry for is `skipped` (`analyzer-unavailable` / `tool-absent`).
 */

import { ANALYZERS, parseAnalyzerJson, type AnalyzerName, type AnalyzerSpec } from '../../analyzerSpecs.js';
import {
  ANALYZER_TIMEOUT_MS, bundledArgv, cutShort, failed, missingReason, runFailure, skipped, type AnalyzerRunResult, type AnalyzerSide, type LauncherExec,
} from './analyzer.js';

const ARTIFACTS = '.builderforce/code-analysis';

export interface BundledRun {
  version: string;
  /** The parsed JSON report. */
  report: Record<string, unknown>;
}

/** What one tool adds to a launch; the rest is the same for every tool. */
export interface BundledOptions {
  /** Writes inputs into the scratch directory first (the import graph's config). */
  prepare?(scratch: string): Promise<void>;
  /** A report the tool writes into the scratch directory instead of stdout (jscpd). */
  reportFile?: string;
  args?(args: string[]): string[];
  /** Maps the parsed report to the shape the tool's readers expect (knip 6 → 5), BEFORE `validate`; every consumer of the run gets the mapped report. */
  normalize?(report: Record<string, unknown>): Record<string, unknown>;
  /** False: the parsed report is not this tool's shape, so the run is `failed` / `invalid-report`. */
  validate?(report: Record<string, unknown>): boolean;
  /** The directory the tool RUNS in, from the side's directory and the scope (knip analyses the directory it runs in). Default: the side's directory. */
  cwd?(dir: string, scope: string): string;
  /** The directory the tool analyses (`{scope}` in its arguments). Default: the whole tree. */
  scope?: string;
  /** A host that bundles nothing launches the pinned `npm exec` instead of skipping the tool (`analyze_codebase` on cloud images and on-prem). */
  npmExec?: boolean;
  /** A bundled tool that prints nothing did not start (a broken install): `skipped`, not `failed`. */
  silentIsUnavailable?: boolean;
}

/** One tool's launch, declared ONCE by its adapter: the run delta's `run` and `analyze_codebase` (`bundledLaunches.ts`) both use it. */
export interface BundledToolLaunch {
  /** The noun of this tool's report in an "Invalid … report" message. */
  reportLabel: string;
  options(side: AnalyzerSide, exec: LauncherExec): BundledOptions;
  /** How many findings of a valid report mean the measurement is incomplete (the import graph: relative imports that resolve to no file); `analyze_codebase` fails the tool on any. */
  unresolved?(report: Record<string, unknown>): number;
}

const npmExecArgv =(spec: AnalyzerSpec, args: readonly string[]): string[] =>
  ['npm', 'exec', '--yes', ...spec.packages.map((p) => `--package=${p}`), `--call=${spec.bin} ${args.join(' ')}`];

/** Runs the pinned tool over the side's tree. Never throws: every failure is a `failed` / `skipped` result. */
export async function runBundled(
  name: AnalyzerName, side: AnalyzerSide, exec: LauncherExec, signal: AbortSignal | undefined, opts: BundledOptions = {},
): Promise<BundledRun | AnalyzerRunResult> {
  const spec = ANALYZERS.find((a) => a.name === name)!;
  const entry = side.entries[name];
  // An in-house analyzer (no npm packages) has no download to fall back to: without an entry it is not measured.
  const viaNpm = !entry && !side.bundled && opts.npmExec === true && spec.packages.length > 0;
  if (!entry && !viaNpm) return skipped(name, missingReason(side), spec.version);
  const scope = opts.scope ?? '.';
  let launched = false;
  let scratch: Awaited<ReturnType<LauncherExec['tempDir']>> | undefined;
  try {
    scratch = await exec.tempDir();
    const dir = scratch.path;
    const base = spec.args.split(' ').map((a) => a.replace('{scope}', () => scope).replace(ARTIFACTS, () => dir));
    const args = opts.args ? opts.args(base) : base;
    const argv = viaNpm ? npmExecArgv(spec, args) : bundledArgv(side, name, args)!;
    await opts.prepare?.(dir);
    const r = await exec.run(argv, { cwd: opts.cwd ? opts.cwd(side.dir, scope) : side.dir, timeoutMs: ANALYZER_TIMEOUT_MS, ...(signal ? { signal } : {}) });
    launched = true;
    if (!r.started) return skipped(name, 'analyzer-unavailable', spec.version);
    if (cutShort(r)) return failed(name, runFailure(r), spec.version);
    const text = opts.reportFile ? await exec.readText(`${dir}/${opts.reportFile}`) : r.stdout;
    if (!text) return entry && opts.silentIsUnavailable ? skipped(name, 'analyzer-unavailable', spec.version) : failed(name, 'exit-failed', spec.version);
    try {
      const report = parseAnalyzerJson(text) as unknown;
      if (!report || typeof report !== 'object') return failed(name, 'invalid-report', spec.version);
      const normalized = opts.normalize ? opts.normalize(report as Record<string, unknown>) : (report as Record<string, unknown>);
      if (opts.validate && !opts.validate(normalized)) return failed(name, 'invalid-report', spec.version);
      return { version: spec.version, report: normalized };
    } catch {
      return failed(name, 'invalid-report', spec.version);
    }
  } catch (error) {
    // A bundled tool whose setup or spawn threw never started: not measured (like one that prints nothing), not failed.
    if (entry && !launched) return skipped(name, 'analyzer-unavailable', spec.version);
    return failed(name, String(error).slice(0, 1000), spec.version);
  } finally {
    if (scratch) void scratch.dispose().catch(() => undefined);
  }
}

export const isRunResult = (v: BundledRun | AnalyzerRunResult): v is AnalyzerRunResult => 'status' in v;
