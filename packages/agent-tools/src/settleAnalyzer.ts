/**
 * settleAnalyzer.ts — one analyzer's entry in an `analyze_codebase` snapshot: THE L3 cache first (a stored result for this
 * tree is not run again), then the failure verdict remembered for the tree, then THE launcher (`runBundled`) on the current
 * tree, its outcome classified. A tool that could not start is `not_measured` (never zero findings); one that ran and broke
 * is `failed`, and a failure that is the tree's own is remembered so the next analysis does not repeat it.
 */

import { hasKnipPackage, knipDirectory } from './delta/adapters/knip.js';
import type { CodeAnalysisSnapshot } from './codeAnalysis.js';
import type { AnalyzerSpec } from './analyzerSpecs.js';
import type { AnalyzerRunResult, AnalyzerSide, LauncherExec } from './delta/adapters/analyzer.js';
import { BUNDLED_LAUNCHES } from './delta/adapters/bundledLaunches.js';
import { isRunResult, runBundled } from './delta/adapters/bundledTool.js';
import type { L3CacheBinding } from './delta/adapters/l3Cache.js';
import { isTransientToolFailure } from './knowledge/analysisRetention.js';

/** THE L3 result cache shared with the run delta, with the normalizer from a raw report to the delta's result shape. */
export type AnalyzeL3 = L3CacheBinding & { toResult(tool: AnalyzerSpec['name'], version: string, raw: unknown): AnalyzerRunResult };

export interface SettledAnalyzer {
  tool: CodeAnalysisSnapshot['tools'][number];
  /** The tool's raw report (what `normalizeAnalysis` reads); null when there is none. */
  raw: unknown;
}

export interface SettleEnv {
  exec: LauncherExec;
  signal?: AbortSignal;
  /** The current tree, as the launcher sees it (`dir` is the repository root). */
  side: AnalyzerSide;
  /** The directory under analysis, relative to the repository root. */
  scope: string;
  l3?: AnalyzeL3;
  /** The timeout message when the tool's OWN time limit (not the run's Stop) ended it; undefined otherwise. */
  timedOut?(): string | undefined;
}

/** What the model and the verdict store read for a launcher failure code (a launch error's own message passes through). */
function failureText(reason: string | undefined, reportLabel: string): string {
  if (reason === 'invalid-report') return `Invalid ${reportLabel} report`;
  if (reason === 'exit-failed') return 'Analyzer output is empty or truncated; scan a smaller project';
  return reason ?? 'Analyzer failed';
}

export async function settleAnalyzer(analyzer: AnalyzerSpec, env: SettleEnv): Promise<SettledAnalyzer> {
  const { name, version } = analyzer;
  const { l3 } = env;
  const done = (tool: { status: string; reason?: string; error?: string }, raw: unknown = null): SettledAnalyzer => ({ tool: { name, version, ...tool } as SettledAnalyzer['tool'], raw });
  // Local launchers can inspect the exact working directory before starting Knip.
  if (name === 'knip' && env.side.dir !== '.') {
    const cwd = knipDirectory(env.side.dir, env.scope);
    if (!await hasKnipPackage(env.exec, cwd)) return done({ status: 'not_measured', reason: 'analyzer-unavailable' });
  }
  // The shared L3 cache: this tree's result of this tool, from the indexer's last pass or a run delta's.
  const l3Key = l3 ? await l3.keyOf(name).catch(() => undefined) : undefined;
  const hit = l3 && l3Key ? await l3.cache.get(l3Key, name).catch(() => undefined) : undefined;
  if (hit?.raw !== undefined) return done({ status: 'complete' }, hit.raw);
  // A failure that is the tree's own (not the moment's) is remembered with the tree: running the tool again repeats it, for minutes.
  const verdicts = l3 && l3Key ? l3.cache.verdicts : undefined;
  const known = verdicts ? await verdicts.get(l3Key!).catch(() => undefined) : undefined;
  if (known) return done({ status: 'failed', error: known.error });
  // `durable`: kept even when the message reads as transient (a tool past its time limit on this tree would wait as long again).
  const fail = async (error: string, raw: unknown = null, durable = false): Promise<SettledAnalyzer> => {
    if (verdicts && (durable || !isTransientToolFailure({ status: 'failed', error }))) await verdicts.put(l3Key!, { status: 'failed', error }).catch(() => undefined);
    return done({ status: 'failed', error }, raw);
  };

  const launch = BUNDLED_LAUNCHES[name];
  // `npmExec` / `silentIsUnavailable` apply only where the host bundles nothing / bundles this tool (the launcher gates them).
  const run = await runBundled(name, env.side, env.exec, env.signal, { ...launch.options(env.side, env.exec), scope: env.scope, npmExec: true, silentIsUnavailable: true });
  if (isRunResult(run)) {
    // Checked only on a failed launch, so a report that arrived in time is never recorded as a timeout.
    const timeout = env.timedOut?.();
    if (timeout) return fail(timeout, null, true);
    return run.status === 'skipped' ? done({ status: 'not_measured', reason: 'analyzer-unavailable' }) : fail(failureText(run.reason, launch.reportLabel));
  }
  const unresolved = launch.unresolved?.(run.report) ?? 0;
  if (unresolved) return fail(`${unresolved} imports could not be resolved; graph coverage is incomplete.`, run.report);
  try {
    if (l3 && l3Key) await l3.cache.put(l3Key, { result: l3.toResult(name, version, run.report), raw: run.report }).catch(() => undefined);
  } catch (error) {
    return fail(String(error).slice(0, 1000));
  }
  return done({ status: 'complete' }, run.report);
}
