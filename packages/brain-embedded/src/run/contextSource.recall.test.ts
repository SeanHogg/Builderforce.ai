/**
 * OWN-G010 — the Brain's context source binds the host's knowledge recall port (`BrainRunRequest.recall`)
 * and asks it once per run; with none bound the source is exactly the empty pack it was.
 */
import { describe, expect, it, vi } from 'vitest';
import type { RecallSource } from '@builderforce/agent-run';
import { brainContextSource } from './contextSource';

describe('brainContextSource — the knowledge port', () => {
  it('regression: with no host port the source is the empty pack and binds no recall', async () => {
    const source = brainContextSource();
    expect(await source.pack({ prompt: 'x', dispatch: { source: 'chat' } })).toEqual({ focus: [], facts: [], recall: [] });
    expect(source.recall).toBeUndefined();
  });

  it('binds the host port, asked once per run for the same request', async () => {
    const port: RecallSource = { recall: vi.fn(async () => [{ text: 'card', source: 'a.md' }]) };
    const source = brainContextSource(port);
    const request = { query: 'refunds', limit: 8 };
    expect(await source.recall!.recall(request)).toEqual([{ text: 'card', source: 'a.md' }]);
    await source.recall!.recall(request);
    expect(port.recall).toHaveBeenCalledTimes(1);
  });
});
