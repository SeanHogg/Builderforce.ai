/**
 * knowledge/analysisProgress.ts — the counter behind the code pack's analyse-phase progress.
 *
 * The units of work are the repo-graph file reads plus one unit per analyzer tool. The total is
 * only known once the file listing is, so nothing is reported before {@link AnalysisProgress.plan}
 * (a tool that settles first is counted and reported with the first report). `done` only grows and
 * never passes `total`; {@link AnalysisProgress.finish} brings the run to `done === total`.
 */

import type { AnalyzerProgress } from '@seanhogg/builderforce-memory/knowledge';
import { ANALYZERS, type AnalyzerName, type AnalyzerToolProgress, type AnalyzerToolsProgress, type TimedToolEntry } from '../codeAnalysisTool.js';
import { ANALYZER_TIMEOUT_MS } from '../delta/adapters/analyzer.js';

/** The progress that crosses the worker: memory's counts, plus where each analyzer tool stands. */
export type CodeAnalyzerProgress = AnalyzerProgress & { analyzers?: AnalyzerToolsProgress };

export interface AnalysisProgress {
    /** The listing is known: `files` will be read, plus the analyzer tools. Idempotent (the first call wins). */
    plan(files: number): void;
    /** `count` more files were read; `path` is the last of them. */
    filesRead(count: number, path?: string): void;
    /** One analyzer tool began; `done` is unchanged. */
    toolStarted(name: AnalyzerName): void;
    /** One analyzer tool settled (complete, failed or not measured). */
    toolSettled(tool: TimedToolEntry): void;
    /** The run is over: everything is counted done. */
    finish(): void;
}

export function createAnalysisProgress(onProgress?: (p: CodeAnalyzerProgress) => void): AnalysisProgress {
    let done = 0;
    let total = 0;
    let planned = false;
    const tools: AnalyzerToolProgress[] = ANALYZERS.map((a) => ({ name: a.name, state: 'pending' }));
    const update = (name: string, change: Partial<AnalyzerToolProgress>): void => {
        const row = tools.find((t) => t.name === name);
        if (row) Object.assign(row, change);
    };
    const emit = (path?: string): void => {
        if (!planned || !onProgress) return;
        // The rows are copied: a report already handed over never changes under its reader.
        const analyzers = { limitMs: ANALYZER_TIMEOUT_MS, tools: tools.map((t) => ({ ...t })) };
        onProgress({ done: Math.min(done, total), total, ...(path ? { path } : {}), analyzers });
    };
    return {
        plan(files) {
            if (planned) return;
            planned = true;
            total = files + ANALYZERS.length;
            emit();
        },
        filesRead(count, path) { done += count; emit(path); },
        toolStarted(name) { update(name, { state: 'running', startedAt: Date.now() }); emit(); },
        toolSettled({ name, status, ms, error }) {
            update(name, { state: status, ...(ms !== undefined ? { ms } : {}), ...(status === 'failed' && error ? { error } : {}) });
            done += 1;
            emit();
        },
        finish() {
            if (!planned) { planned = true; total = ANALYZERS.length; }
            done = total;
            emit();
        },
    };
}
