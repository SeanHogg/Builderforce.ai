import type { PartitionRegistry } from '@seanhogg/builderforce-memory/knowledge';
import { defineTool, type ToolDefinition } from './tool.js';
import { scopeArgError } from './scopeArg.js';
import { normalizeAnalysis, type CodeAnalysisSnapshot } from './codeAnalysis.js';
import { ANALYZERS, bundledAnalyzers } from './analyzerSpecs.js';
import { GIT, gitText, workspaceFingerprint } from './knowledge/workspaceFingerprint.js';
import type { AnalyzerName } from './analyzerSpecs.js';
import { ANALYZER_TIMEOUT_MS, type AnalyzerSide, type LauncherExec } from './delta/adapters/analyzer.js';
import { settleAnalyzer, type AnalyzeL3 } from './settleAnalyzer.js';
import { shellAnalyzerExec } from './shellAnalyzerExec.js';

// The pinned specs, the bundled-entry registry and the launch commands live in `analyzerSpecs.ts` (the launcher
// `delta/adapters/bundledTool.ts` and the adapters import them from there); every consumer still imports them from here.
export {
  ANALYZERS, analyzerCommand, bundledAnalyzers, importGraphConfig, importGraphConfigWith, knipRemoveFilesCommand, knipReportCommand,
  parseAnalyzerJson, setBundledAnalyzers, TYPESCRIPT_PIN,
} from './analyzerSpecs.js';
export type { AnalyzerName, AnalyzerSpec, BundledAnalyzerEntries } from './analyzerSpecs.js';

/** A tool's entry in a snapshot, with the wall time its analyzer took (additive and optional: snapshots stored or uploaded without it still parse). */
export type TimedToolEntry = CodeAnalysisSnapshot['tools'][number] & { ms?: number };

/** Every analyzer's state while an analysis runs, for the per-tool progress bars. */
export type AnalyzerToolState = 'pending' | 'running' | 'complete' | 'failed' | 'not_measured';
export interface AnalyzerToolProgress { name: AnalyzerName; state: AnalyzerToolState; startedAt?: number; ms?: number; error?: string }
/** Every analyzer's state in run order, and the time limit each one has. */
export interface AnalyzerToolsProgress { limitMs: number; tools: AnalyzerToolProgress[] }

export interface AnalyzeCodebaseOptions {
  /** A local host can run the bundled tools directly with bounded output and process-tree cancellation. */
  launcher?: { exec: LauncherExec; dir: string };
  /** Layer registry whose disallowed pairs become the import graph's `forbidden` rules. */
  partitions?: PartitionRegistry;
  /** Told each time one analyzer tool has settled (complete, failed or not measured), in order: the run's progress. */
  onToolSettled?(tool: TimedToolEntry): void;
  /** Told as each analyzer tool begins, in {@link ANALYZERS} order. */
  onToolStarted?(name: AnalyzerName): void;
  /** Wall-clock bound of ONE analyzer tool (setup included); default {@link ANALYZER_TIMEOUT_MS}. */
  analyzerTimeoutMs?: number;
  /**
   * THE L3 result cache shared with the run delta (`delta/adapters/l3Cache.ts`): a tool whose result is stored for this
   * tree is not run again, and a fresh result is stored. The tools then exclude the folders git ignores, exactly as the
   * delta's adapters do, so one key names one result. `toResult` normalizes a raw report into the delta's result shape.
   */
  l3?: AnalyzeL3;
}

export function createAnalyzeCodebaseTool(options: AnalyzeCodebaseOptions = {}): ToolDefinition {
  const l3 = options.l3;
  const timeoutMs = options.analyzerTimeoutMs ?? ANALYZER_TIMEOUT_MS;
  return defineTool({
    name: 'analyze_codebase',
    workspace: { name: 'analyze', adapter: 'analyze' },
    description: 'Measure JS/TS import edges and cycles (runtime and type-only, apart) and layer-rule violations with the built-in import graph, duplicate code with jscpd, and unused-file/export/dependency candidates with Knip. Runs the analyzers bundled with the host when it ships them; jscpd and Knip otherwise download their pinned packages through npm cache on first use, and the import graph (built in, no npm form) is not_measured where the host does not bundle it. An analyzer that cannot start is reported not_measured, never as zero findings. Writes per-scan artifacts under .builderforce/code-analysis. The audit host saves the full snapshot for the visualizer; cloud images return a bounded summary after upload. Report findings normally after this tool. Preserve failed-tool coverage; do not claim missing results are clean.',
    parameters: { type: 'object', properties: { path: { type: 'string', description: 'Relative project/package directory; use a smaller package for large monorepos. Defaults to repository root.' } } },
    requires: ['shell', 'repo.read'],
    async execute(args, ctx) {
      const scope = typeof args.path === 'string' ? args.path : '.';
      const scopeError = scopeArgError(scope);
      if (scopeError) return { data: { error: scopeError } };
      const tools: CodeAnalysisSnapshot['tools'] = [];
      const id = crypto.randomUUID();
      const outputs: unknown[] = [];
      // Bound to the shared L3 cache: the tools exclude what git ignores, exactly as the run delta's adapters do.
      const ignored = l3 ? await l3.ignored().catch(() => [] as readonly string[]) : undefined;
      const entries = bundledAnalyzers();
      // The current tree is the one side; a host that bundles its analyzers never downloads one (an absent entry is "not measured").
      const side: AnalyzerSide = {
        side: 'after', dir: options.launcher?.dir ?? '.', changed: [], entries: entries ?? {}, bundled: entries !== undefined,
        ...(ignored ? { ignored } : {}), ...(options.partitions ? { partitions: options.partitions } : {}),
      };
      for (const analyzer of ANALYZERS) {
        options.onToolStarted?.(analyzer.name);
        // Each entry is stamped with the wall time its analyzer took.
        const began = Date.now();
        // Each tool has its own time limit beside the run's Stop, so one slow tool cannot hold the whole analysis.
        const deadline = AbortSignal.timeout(timeoutMs);
        const toolCtx = { ...ctx, signal: ctx.signal ? AbortSignal.any([ctx.signal, deadline]) : deadline };
        const timedOut = (): string | undefined => (deadline.aborted && !ctx.signal?.aborted ? `${analyzer.name} timed out after ${Math.round(timeoutMs / 1000)}s` : undefined);
        const settled = await settleAnalyzer(analyzer, { exec: options.launcher?.exec ?? shellAnalyzerExec(toolCtx), signal: toolCtx.signal, side, scope, timedOut, ...(l3 ? { l3 } : {}) });
        outputs.push(settled.raw);
        const tool = { ...settled.tool, ms: Date.now() - began } as TimedToolEntry;
        tools.push(tool);
        options.onToolSettled?.(tool);
      }
      const { commit, branch, dirty, dirtyHash } = await workspaceFingerprint(ctx);
      const remote = (await gitText(ctx, `${GIT} remote get-url origin`))?.trim().replace(/^git@github.com:/, 'https://github.com/').replace(/\.git$/, '');
      const repository = remote && /^https:\/\/github\.com\/[\w.-]+\/[\w.-]+$/.test(remote) ? remote : undefined;
      const snapshot: CodeAnalysisSnapshot = { version: 1, id, capturedAt: new Date().toISOString(),
        source: { commit, branch, scope, dirty, ...(dirtyHash ? { dirtyHash } : {}), ...(repository ? { repository } : {}) }, tools,
        ...normalizeAnalysis(outputs[0], outputs[1], outputs[2], scope),
      };
      return { data: { snapshot } };
    },
  });
}

/** The runner with no layer rules — the `analyze_codebase` tool every surface registers. */
export const analyzeCodebaseTool = createAnalyzeCodebaseTool();

/** What the model reads once the full snapshot is saved for the visualizer — a bounded
 *  summary, never the whole graph. */
export function savedCodeAnalysisSummary(snapshot: CodeAnalysisSnapshot) {
  return { ok: true, artifactSaved: true, snapshotId: snapshot.id, tools: snapshot.tools,
    files: snapshot.nodes.length, dependencies: snapshot.edges.length, findings: snapshot.issues.length };
}
