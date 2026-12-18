/** The cloud run's model seam hands the transport the turn's sampling (pipeline-bench D4), so a cassette records what the policy decided. */
import { describe, expect, it } from 'vitest';
import type { ModelRequest } from '@builderforce/agent-run';
import { runProxyOf } from './transportProxy';

async function asked(body: Record<string, unknown>): Promise<ModelRequest> {
  const seen: ModelRequest[] = [];
  const proxy = runProxyOf({ complete: async (request) => { seen.push(request); return { content: 'ok' }; } }, () => { throw new Error('unused'); });
  await proxy.complete({ messages: [{ role: 'user', content: 'hi' }], ...body } as never);
  return seen[0]!;
}

describe('the cloud run model seam: sampling', () => {
  it('regression: temperature and top_p reach the transport as ModelRequest.sampling', async () => {
    expect((await asked({ temperature: 0.2, top_p: 0.8 })).sampling).toEqual({ temperature: 0.2, topP: 0.8 });
    expect((await asked({ temperature: 0 })).sampling).toEqual({ temperature: 0 });
  });

  it('carries nucleus sampling alone as it was sent, and no sampling when the body names none', async () => {
    expect((await asked({ top_p: 0.8 })).sampling).toEqual({ topP: 0.8 });
    expect(await asked({})).not.toHaveProperty('sampling');
  });
});
