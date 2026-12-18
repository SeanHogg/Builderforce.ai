/** The Brain's model port sends the sampling the model policy decided for the turn (pipeline-bench D4), never one of its own. */
import { describe, expect, it } from 'vitest';
import type { ModelRequest } from '@builderforce/agent-run';
import { brainModelTransport } from './modelTransport';
import type { BrainStreamFn } from '../runStore/runTypes';

async function streamOptsOf(request: ModelRequest): Promise<Record<string, unknown>> {
  let seen: Record<string, unknown> = {};
  const stream = (async (opts: Record<string, unknown>) => {
    seen = opts;
    return { text: 'ok', toolCalls: [], finishReason: 'stop' };
  }) as unknown as BrainStreamFn;
  const transport = brainModelTransport({
    turn: { open: () => ({ handlers: {}, maxTokens: undefined, completed: () => undefined, failed: (e: unknown) => e }) },
    stream,
  });
  await transport.complete(request);
  return seen;
}

const messages = [{ role: 'user' as const, content: 'go' }];

describe('brainModelTransport sampling', () => {
  it('regression: the Brain model port hands the stream the decided temperature and topP', async () => {
    expect(await streamOptsOf({ messages, role: 'plan', sampling: { temperature: 0, topP: 0.5 } })).toMatchObject({ temperature: 0, topP: 0.5 });
  });

  it('hands the stream no sampling when the request carries none (the stream falls back to the same table)', async () => {
    const opts = await streamOptsOf({ messages, role: 'plan' });
    expect(opts).not.toHaveProperty('temperature');
    expect(opts).not.toHaveProperty('topP');
  });
});
