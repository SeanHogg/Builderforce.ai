/**
 * A run whose model exclusion is binding (a reviewer must not run on a model that wrote the change) compacts its history on no
 * excluded model either: the summary call drops an excluded model and names the exclusion to the gateway.
 */
import { describe, expect, it, vi } from 'vitest';

vi.mock('@seanhogg/builderforce-memory/working', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@seanhogg/builderforce-memory/working')>()),
  // The completion port is the part under test: ask it once, as the memory package's summarizer would.
  summarizeTranscript: async (completion: (call: { system: string; user: string; maxTokens: number }) => Promise<string>) =>
    completion({ system: 'sys', user: 'user', maxTokens: 64 }),
}));

import { brainCompaction } from './brainFold';

type Options = { model?: string; excludeModels?: string[] };

function foldWith(over: { model?: string; excludeModels?: string[]; excludeModelsBinding?: boolean }) {
  const calls: Options[] = [];
  const stream = async (options: Options) => { calls.push(options); return { text: 'note' }; };
  const run = {
    c: { abort: undefined },
    systemPrompt: 'sys',
    req: { stream, ...(over.excludeModels ? { excludeModels: over.excludeModels } : {}), ...(over.excludeModelsBinding ? { excludeModelsBinding: true } : {}) },
    policy: { model: over.model },
    metadata: {},
  };
  const { options } = brainCompaction(run as never);
  return { calls, summarize: () => options.history.summarize([] as never, undefined) };
}

describe('brainCompaction: the summary call and a binding exclusion', () => {
  it('regression: a summary is never asked of an excluded model and carries the exclusion to the gateway', async () => {
    const { calls, summarize } = foldWith({ model: 'w/writer', excludeModels: ['w/writer'], excludeModelsBinding: true });
    await summarize();
    expect(calls[0]!.model).toBeUndefined();
    expect(calls[0]!.excludeModels).toEqual(['w/writer']);
  });

  it('keeps an allowed model, and leaves a run without a binding untouched', async () => {
    const allowed = foldWith({ model: 'ok/model', excludeModels: ['w/writer'], excludeModelsBinding: true });
    await allowed.summarize();
    expect(allowed.calls[0]!.model).toBe('ok/model');
    const hint = foldWith({ model: 'w/writer', excludeModels: ['w/writer'] });
    await hint.summarize();
    expect(hint.calls[0]!.model).toBe('w/writer');
    expect(hint.calls[0]).not.toHaveProperty('excludeModels');
  });
});
