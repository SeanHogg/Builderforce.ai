/** What the cloud model seam does NOT hand the transport: the fields a `ModelRequest` has no place for (so a cassette cannot see them). */
import { describe, expect, it } from 'vitest';
import type { ModelRequest } from '@builderforce/agent-run';
import { runProxyOf } from './transportProxy';

describe('the cloud run model seam: dropped fields', () => {
  it('regression: tool_choice, excludeModels, temperature and reasoning never reach the transport', async () => {
    const asked: ModelRequest[] = [];
    const proxy = runProxyOf({ complete: async (request) => { asked.push(request); return { content: 'ok' }; } }, () => { throw new Error('unused'); });
    await proxy.complete({
      messages: [{ role: 'user', content: 'hi' }], model: 'm', max_tokens: 10,
      tool_choice: 'auto', excludeModels: ['x'], temperature: 0.2, reasoning: { effort: 'low' },
    } as never);
    expect(asked[0]).toEqual({ messages: [{ role: 'user', content: 'hi' }], model: 'm', maxTokens: 10, sampling: { temperature: 0.2 } });
  });
});
