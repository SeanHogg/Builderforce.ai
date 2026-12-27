/**
 * delta/adapters/knip.ts — unused files, exports and dependencies (PRD 41 §C8.1) from the bundled knip, on one side's
 * tree. The report is normalized by memory's `normalizeAnalysis` and identified by its `identityOfIssue` — the SAME
 * ids and anchors the codebase analysis and its compare use (§C3), so a knip finding is one finding everywhere.
 */

import { identityOfIssue, normalizeAnalysis } from '@seanhogg/builderforce-memory/knowledge';
import { ANALYZER_VERSIONS } from '../../analyzerPins.js';
import { okResult, skipped, type AnalyzerRunFinding, type DeltaAnalyzer, type LauncherExec } from './analyzer.js';
import { isRunResult, runBundled, type BundledToolLaunch } from './bundledTool.js';

export const KNIP_TOOL = 'knip';

const SEVERITY: Readonly<Record<string, AnalyzerRunFinding['severity']>> = {
  'unused-export': 'info',
  'unused-file': 'warn',
  'unused-dependency': 'warn',
};

/**
 * knip 6's JSON report → the shape `normalizeAnalysis` (and every reader of a knip report) reads (pure).
 * v5 wrote `{ files: string[], issues }`; v6 writes only `issues`, an unused file being a row whose `files` array is non-empty.
 * A report that already has a top-level `files` (v5) passes through unchanged. `issues` are kept as they are.
 */
export function knipReportCompat(report: Record<string, unknown>): Record<string, unknown> {
  if (Array.isArray(report.files) || !Array.isArray(report.issues)) return report;
  const files = (report.issues as { file?: unknown; files?: unknown }[])
    .filter((row) => row && typeof row.file === 'string' && Array.isArray(row.files) && row.files.length > 0)
    .map((row) => row.file as string);
  return { ...report, files };
}

/** knip's JSON report → findings (pure). */
export function knipFindings(report: unknown, side: 'before' | 'after'): AnalyzerRunFinding[] {
  return normalizeAnalysis(undefined, undefined, report).issues
    .filter((issue) => SEVERITY[issue.kind] !== undefined)
    .map((issue): AnalyzerRunFinding => {
      const loc = issue.locations[0];
      return {
        kind: issue.kind,
        identity: identityOfIssue(issue),
        severity: SEVERITY[issue.kind]!,
        confidence: 'measured',
        params: { ...(issue.symbol !== undefined ? { symbol: issue.symbol } : {}), ...(loc ? { file: loc.path } : {}) },
        evidence: issue.locations.map((l) => ({ side, path: l.path, ...(l.startLine > 1 ? { line: l.startLine } : {}) })),
      };
    });
}

/** The ONE launch of knip (the run delta's `run` and `analyze_codebase` both use it). */
export const knipLaunch: BundledToolLaunch = {
  reportLabel: 'unused-code',
  options: () => ({
    // Knip analyses the directory it RUNS in, so the scope is its working directory rather than a `cd` written into the command.
    cwd: knipDirectory,
    normalize: knipReportCompat,
    validate: (report) => Array.isArray(report.issues),
  }),
};

export function knipDirectory(dir: string, scope: string): string {
  return scope === '.' ? dir : dir === '.' ? scope : `${dir}/${scope}`;
}

/** Knip requires a package in its working directory. A parent folder of repositories is not one. */
export async function hasKnipPackage(exec: LauncherExec, dir: string): Promise<boolean> {
  return (await exec.readText(`${dir}/package.json`)) !== undefined;
}

export const knipAnalyzer: DeltaAnalyzer = {
  tool: KNIP_TOOL,
  inputs: ['package.json', 'knip.json', 'knip.jsonc', '.knip.json', '.knip.jsonc', 'knip.config.ts', 'knip.config.js', 'tsconfig.json'],
  async run(side, exec, signal) {
    // knip analyses the package whose manifest sits at the tree's root; a tree with none (a folder of packages) has nothing
    // for it to read, which knip reports as text, not JSON. Not measured (`no-config`), never a failed run.
    if (!await hasKnipPackage(exec, side.dir)) return skipped(KNIP_TOOL, 'no-config', ANALYZER_VERSIONS.knip);
    const r = await runBundled('knip', side, exec, signal, knipLaunch.options(side, exec));
    if (isRunResult(r)) return r;
    return { ...okResult(KNIP_TOOL, r.version, knipFindings(r.report, side.side)), raw: r.report };
  },
};
