import { beforeEach, describe, expect, it } from 'vitest';
import { resetBrainRunStore, startRun, getRunSnapshot } from '../brainRunStore';
import { StreamInterruptedError } from '../streamChatCompletion';

beforeEach(() => resetBrainRunStore());

describe('the run-level model exclusion rides the model policy', () => {
  it('regression: a reviewer\'s excluded models survive a failover turn', async () => {
    const excluded: Array<string[] | undefined> = [];
    await startRun(5911, {
      entryPoint: 'vscode',
      resolvedSystemPrompt: 'sys',
      excludeModels: ['writer/model-a'],
      tools: [{ type: 'function' as const, function: { name: 'read_file', description: 'read', parameters: {} } }],
      runTool: async () => ({ ok: true, content: 'ok' }),
      stream: async (opts) => {
        excluded.push(opts.excludeModels);
        if (excluded.length === 1) throw new StreamInterruptedError('the model failed mid-answer: overloaded', 'xai-oauth/grok-4.5');
        return { text: 'Review done.', toolCalls: [], finishReason: 'stop' };
      },
      persistence: { sendMessages: async () => [] },
      userTurn: 'review a.ts',
    });
    // The first ask already avoids the writer; the failover ask avoids the writer AND the model that broke.
    expect(excluded[0]).toEqual(['writer/model-a']);
    expect(excluded[1]).toEqual(expect.arrayContaining(['writer/model-a', 'xai-oauth/grok-4.5']));
    expect(getRunSnapshot(5911).error).toBe('');
  });
});
