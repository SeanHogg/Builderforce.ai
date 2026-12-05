import { describe, expect, it, vi } from 'vitest';
import type { CodeAnalyzerProgress } from './analysisProgress.js';
import { analyzerToolsOf, forgetAnalyzerTools } from './analyzerTools.js';
import { workspaceCodeAnalyzers } from './reviewRunner.js';

describe('analyzer tool states beside the review\'s analyse phase', () => {
    it('notes them under the root and still hands memory done/total', async () => {
        const analyzers = { limitMs: 1000, tools: [{ name: 'knip' as const, state: 'running' as const, startedAt: 1 }] };
        const report: CodeAnalyzerProgress = { done: 1, total: 4, analyzers };
        const onProgress = vi.fn();
        const port = workspaceCodeAnalyzers({
            caps: {} as never,
            runner: async (_rootId, hooks) => { hooks.onProgress?.(report); return { extracted: [], snapshot: null }; },
        });
        await port.analyse('root-tools', undefined, onProgress);
        expect(analyzerToolsOf('root-tools')).toEqual(analyzers);
        expect(onProgress).toHaveBeenCalledWith(expect.objectContaining({ done: 1, total: 4 }));
        forgetAnalyzerTools('root-tools');
        expect(analyzerToolsOf('root-tools')).toBeUndefined();
    });
});
