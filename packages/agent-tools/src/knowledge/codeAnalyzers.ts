/**
 * knowledge/codeAnalyzers.ts — the code pack's `AnalyzerPort` (PRD 38 §4.5).
 *
 * The analyzers are NOT run here and never re-implemented: the host's `run` executes the
 * existing runner (`analyze_codebase` — the import graph, jscpd, knip — through the
 * surface's shell capability, cached per sha by the host; on web hosts it returns the last
 * uploaded snapshot) and, where it has one, the repo map's serialized file graph. This
 * port only converts that output into root-level `Extracted`.
 *
 * Pure: the shell is reached only through the injected {@link ToolContext}. Worker-safe.
 */

import type { AnalyzerPort, AnalyzerProgress, Extracted, PartitionRegistry } from '@seanhogg/builderforce-memory/knowledge';
import type { CodeAnalysisSnapshot } from '../codeAnalysis.js';
import { createAnalyzeCodebaseTool, type AnalyzeCodebaseOptions } from '../codeAnalysisTool.js';
import type { ToolContext } from '../tool.js';
import { analysisToExtractedYielding, repoGraphToExtracted, type SerializedRepoGraphShape } from './codeExtracted.js';

/** What one analyzer run hands back. Either part may be absent (no shell, no map). */
export interface CodeAnalysisRun {
    analysis?: CodeAnalysisSnapshot | null;
    repoGraph?: SerializedRepoGraphShape | null;
}

export interface CodeAnalyzersDeps {
    run(rootId: string, signal?: AbortSignal, onProgress?: (p: AnalyzerProgress) => void): Promise<CodeAnalysisRun>;
}

/** The root-level `Extracted` of one analyzer run (the repo graph's, then the analyzers'); yields between files. */
export async function extractedOf(run: CodeAnalysisRun, rootId: string, signal?: AbortSignal): Promise<Extracted[]> {
    const graph = run.repoGraph && !signal?.aborted ? await repoGraphToExtracted(run.repoGraph, rootId, signal) : [];
    const analysis = run.analysis && !signal?.aborted ? await analysisToExtractedYielding(run.analysis, rootId, signal) : [];
    // A stopped conversion is abandoned whole: never half the rows.
    return signal?.aborted ? [] : [...graph, ...analysis];
}

export function codeAnalyzers(deps: CodeAnalyzersDeps): AnalyzerPort {
    return {
        async analyse(rootId: string, signal?: AbortSignal, onProgress?: (p: AnalyzerProgress) => void): Promise<Extracted[]> {
            return extractedOf(await deps.run(rootId, signal, onProgress), rootId, signal);
        },
    };
}

/**
 * Runs the existing `analyze_codebase` runner on a surface with a shell, with the layer
 * rules handed to the import graph when `partitions` is given. The snapshot, or null
 * when the runner refused the scope.
 */
export async function runCodeAnalysis(
    ctx: ToolContext,
    opts: { launcher?: AnalyzeCodebaseOptions['launcher']; path?: string; partitions?: PartitionRegistry; onToolStarted?: AnalyzeCodebaseOptions['onToolStarted']; onToolSettled?: AnalyzeCodebaseOptions['onToolSettled']; l3?: AnalyzeCodebaseOptions['l3'] } = {},
): Promise<CodeAnalysisSnapshot | null> {
    const tool = createAnalyzeCodebaseTool({
        ...(opts.launcher ? { launcher: opts.launcher } : {}),
        ...(opts.partitions ? { partitions: opts.partitions } : {}),
        ...(opts.onToolStarted ? { onToolStarted: opts.onToolStarted } : {}),
        ...(opts.onToolSettled ? { onToolSettled: opts.onToolSettled } : {}),
        ...(opts.l3 ? { l3: opts.l3 } : {}),
    });
    const result = await tool.execute(opts.path ? { path: opts.path } : {}, ctx);
    const snapshot = result.data['snapshot'];
    return snapshot && typeof snapshot === 'object' ? (snapshot as CodeAnalysisSnapshot) : null;
}
