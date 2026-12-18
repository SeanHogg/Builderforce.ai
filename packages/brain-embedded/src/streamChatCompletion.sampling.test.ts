/**
 * The Brain stream's sampling comes from the ONE role table (pipeline-bench D4): a turn the run decided sends its decision, a call
 * with none sends the table's row for its role, and a `providerSampling` runtime is sent no temperature at all.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { samplingFor } from '@builderforce/agent-run';
import { streamChatCompletion, type BrainTransport } from './streamChatCompletion';

const transport: BrainTransport = { baseUrl: 'https://gw.example', getToken: () => 'tok' };

function done(): Response {
  const body = new ReadableStream<Uint8Array>({ start(c) { c.enqueue(new TextEncoder().encode('data: [DONE]\n')); c.close(); } });
  return new Response(body, { status: 200 });
}

async function bodyOf(opts: Partial<Parameters<typeof streamChatCompletion>[0]>): Promise<Record<string, unknown>> {
  const fetchMock = vi.fn(async () => done());
  vi.stubGlobal('fetch', fetchMock);
  await streamChatCompletion({ messages: [], transport, ...opts } as Parameters<typeof streamChatCompletion>[0]);
  return JSON.parse((fetchMock.mock.calls[0]![1] as RequestInit).body as string) as Record<string, unknown>;
}

afterEach(() => vi.unstubAllGlobals());

describe('streamChatCompletion sampling', () => {
  it('regression: brain path temperature comes from the role table', async () => {
    for (const role of ['plan', 'review', 'code', 'chat', 'utility']) {
      expect((await bodyOf({ role })).temperature).toBe(samplingFor(role).temperature);
    }
    expect((await bodyOf({})).temperature).toBe(samplingFor('chat').temperature);
  });

  it('sends the decided temperature and top_p as they are', async () => {
    expect(await bodyOf({ role: 'plan', temperature: 0.6, topP: 0.9 })).toMatchObject({ temperature: 0.6, top_p: 0.9 });
  });

  it('a providerSampling runtime is sent neither temperature nor top_p', async () => {
    const body = await bodyOf({ role: 'plan', temperature: 0.6, topP: 0.9, transport: { ...transport, providerSampling: true } });
    expect(body).not.toHaveProperty('temperature');
    expect(body).not.toHaveProperty('top_p');
  });
});
