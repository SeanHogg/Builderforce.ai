/**
 * regression: the shared streamer reads an on-device engine's `usage.compute` (bfi through the page shim, the editor's host
 * engine or a local `bfi serve`) with the ONE parser, and `toCompletion` hands it to the kernel as `ModelCompletion.compute`.
 * A stream that reports none (the gateway) carries none: no zeros are invented.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { streamChatCompletion, type BrainTransport } from './streamChatCompletion';
import { toCompletion } from './run/modelTransport';

function sseResponse(lines: string[]): Response {
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      const enc = new TextEncoder();
      for (const l of lines) controller.enqueue(enc.encode(l));
      controller.close();
    },
  });
  return new Response(body, { status: 200 });
}

const transport: BrainTransport = { baseUrl: 'http://127.0.0.1:4111', getToken: () => null };
const chunk = (o: unknown) => `data: ${JSON.stringify(o)}\n`;

async function stream(usage: unknown) {
  vi.stubGlobal('fetch', vi.fn(async () => sseResponse([
    chunk({ model: 'local/bfi/m', choices: [{ index: 0, delta: { content: 'hi' } }] }),
    chunk({ choices: [], usage }),
    'data: [DONE]\n',
  ])));
  return streamChatCompletion({ messages: [{ role: 'user', content: 'go' }], transport });
}

afterEach(() => vi.unstubAllGlobals());

describe('regression: compute use through the shared streamer', () => {
  it('parses usage.compute from the closing chunk onto the result and the completion', async () => {
    const result = await stream({
      prompt_tokens: 5, completion_tokens: 1,
      compute: { device: 'cpu', adapter: null, gpuBusyMs: null, gpuBusyShare: null, layersOffloaded: 0, layersTotal: 24, peakRamBytes: 2_000_000_000, decodeTokensPerSec: 12.5 },
    });
    expect(result.compute).toMatchObject({ device: 'cpu', layersOffloaded: 0, layersTotal: 24, peakRamBytes: 2_000_000_000, decodeTokensPerSec: 12.5, gpuBusyShare: null, prefillTokensPerSec: null });
    expect(toCompletion(result).compute).toEqual(result.compute);
    expect(result.usage).toMatchObject({ prompt: 5, completion: 1 });
  });

  it('carries no compute for a stream that reported none', async () => {
    const result = await stream({ prompt_tokens: 5, completion_tokens: 1 });
    expect(result).not.toHaveProperty('compute');
    expect(toCompletion(result)).not.toHaveProperty('compute');
  });

  it('carries no compute when the engine sent a garbage compute field', async () => {
    const result = await stream({ prompt_tokens: 5, compute: 'gpu' });
    expect(result).not.toHaveProperty('compute');
  });
});
