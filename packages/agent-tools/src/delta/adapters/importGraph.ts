/**
 * delta/adapters/importGraph.ts — the L3 cross-check of the B5 graph rules (PRD 41 §B7, §C7 modularity) from the
 * in-house import graph (`@builderforce/code/importGraph`: oxc's parser and resolver, no TypeScript compiler API), on one
 * side's tree, with the analysis's own configuration (`importGraphConfig`: the exclusions plus the layer registry's
 * `forbidden` rules, read from the BEFORE side).
 *
 *  - `dependency-cycle`: one per distinct cycle, anchored on the hash of its sorted member set (never on one member, which
 *    a new file sorting first would move); a cycle that gains or loses a file matches by member overlap (memory lineage
 *    rule 3) and reads `changed`. A RUNTIME cycle is a warning; a cycle that closes only through `import type` edges
 *    (it compiles away) is `info`, with `typeOnly` in its params and its own anchor, so the two never match each other;
 *  - `forbidden-dependency`: one per violated `forbidden` rule edge, anchored on `<rule>@<from>→<to>`, at the rule's
 *    own severity.
 *
 * The report keeps dependency-cruiser's field names (`modules[].dependencies[]`, `summary.violations`), so a raw report
 * stored before the replacement still reads here.
 */

import { hashText } from '@seanhogg/builderforce-memory/ingest';
import { composeAnchor } from '@seanhogg/builderforce-memory/knowledge';
import { importGraphConfigWith } from '../../analyzerSpecs.js';
import { okResult, relPath, type AnalyzerRunFinding, type DeltaAnalyzer } from './analyzer.js';
import { isRunResult, runBundled, type BundledToolLaunch } from './bundledTool.js';

export const IMPORT_GRAPH_TOOL = 'import-graph';

type Dep = { resolved?: unknown; circular?: unknown; typeOnlyCycle?: unknown; cycle?: unknown };
type Mod = { source?: unknown; dependencies?: Dep[] };
type Violation = { from?: unknown; to?: unknown; type?: unknown; rule?: { name?: unknown; severity?: unknown } };

const SEVERITY: Readonly<Record<string, AnalyzerRunFinding['severity']>> = { error: 'error', warn: 'warn', info: 'info' };

const cycleNames = (cycle: unknown): string[] =>
  Array.isArray(cycle) ? cycle.map((c) => (typeof c === 'string' ? c : (c as { name?: unknown })?.name)).filter((n): n is string => typeof n === 'string') : [];

/** The import graph's JSON report → findings (pure). */
export function importGraphFindings(report: unknown, dir: string, side: 'before' | 'after'): AnalyzerRunFinding[] {
  const r = (report ?? {}) as { modules?: Mod[]; summary?: { violations?: Violation[] } };
  const out = new Map<string, AnalyzerRunFinding>();
  for (const m of Array.isArray(r.modules) ? r.modules : []) {
    if (typeof m.source !== 'string') continue;
    for (const d of m.dependencies ?? []) {
      const typeOnly = !d.circular && d.typeOnlyCycle === true;
      if (!d.circular && !typeOnly) continue;
      const names = cycleNames(d.cycle);
      const members = [...new Set([m.source, ...(names.length > 0 ? names : typeof d.resolved === 'string' ? [d.resolved] : [])].map((p) => relPath(dir, p)))].sort();
      if (members.length < 2) continue;
      const id = `${typeOnly ? 'dependency-cycle:type-only' : 'dependency-cycle'}:${members.join('|')}`;
      if (out.has(id)) continue;
      out.set(id, {
        kind: 'dependency-cycle',
        identity: { id, anchor: composeAnchor('dependency-cycle', 1, 'group', `${typeOnly ? 'type-cycle' : 'cycle'}:${hashText(members.join('\n'))}`), anchorKind: 'group', members },
        severity: typeOnly ? 'info' : 'warn', confidence: 'measured', params: typeOnly ? { members: members.length, typeOnly: 'true' } : { members: members.length },
        evidence: members.map((path) => ({ side, path })),
      });
    }
  }
  for (const v of r.summary?.violations ?? []) {
    if (v.type === 'cycle' || typeof v.from !== 'string' || typeof v.to !== 'string') continue;
    const from = relPath(dir, v.from), to = relPath(dir, v.to);
    const rule = typeof v.rule?.name === 'string' ? v.rule.name : 'forbidden';
    const id = `forbidden-dependency:${rule}:${from}->${to}`;
    out.set(id, {
      kind: 'forbidden-dependency',
      identity: { id, anchor: composeAnchor('forbidden-dependency', 1, 'file', `${rule}@${from}->${to}`), anchorKind: 'file', members: [from, to].sort() },
      severity: SEVERITY[String(v.rule?.severity)] ?? 'warn', confidence: 'measured', params: { rule, from, to },
      evidence: [{ side, path: from, note: rule }],
    });
  }
  return [...out.values()];
}

/** Relative imports that resolve to no file: the graph then has holes, which `analyze_codebase` reports as a failed tool. */
const unresolvedImports = (report: Record<string, unknown>): number =>
  (report.modules as Mod[]).flatMap((m) => m.dependencies ?? []).filter((d) => (d as { couldNotResolve?: boolean }).couldNotResolve).length;

/** The ONE launch of the import graph (the run delta's `run` and `analyze_codebase` both use it). */
export const importGraphLaunch: BundledToolLaunch = {
  reportLabel: 'dependency',
  unresolved: unresolvedImports,
  // The analysis's own configuration with the layer registry's rules (read from the BEFORE side by the host), plus the
  // folders git ignores in the after tree, so both sides measure one file universe.
  options: (side, exec) => ({
    prepare: (scratch) => exec.writeText(`${scratch}/dependencies.json`, JSON.stringify(importGraphConfigWith(side.partitions, side.ignored))),
    validate: (report) => Array.isArray(report.modules),
  }),
};

export const importGraphAnalyzer: DeltaAnalyzer = {
  tool: IMPORT_GRAPH_TOOL,
  // What changes resolution: the manifests (package `exports`, workspace links) and the tsconfig `paths`.
  inputs: ['package.json', 'tsconfig.json', 'jsconfig.json'],
  async run(side, exec, signal) {
    const r = await runBundled('import-graph', side, exec, signal, importGraphLaunch.options(side, exec));
    if (isRunResult(r)) return r;
    return { ...okResult(IMPORT_GRAPH_TOOL, r.version, importGraphFindings(r.report, side.dir, side.side)), raw: r.report };
  },
};
