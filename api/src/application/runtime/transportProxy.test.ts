import { describe, expect, it, vi } from 'vitest';
import type { ModelRequest, ModelTransport } from '@builderforce/agent-run';
import { readProxyChoice, type LlmProxyService } from '../llm/LlmProxyService';
import { toGatewayMessage } from './cloudAdapterModel';
import { runProxyOf } from './transportProxy';

/** A transport spoken as the run's proxy, as the cloud host binds it. */
const proxyOf = (transport: ModelTransport) => runProxyOf(transport, () => { throw new Error('the plan proxy is not built when a transport is supplied'); });

describe('the cloud run model seam (pipeline bench)', () => {
  it('regression: without a transport the plan proxy is built and used exactly as before', () => {
    const plan = { complete: vi.fn() } as unknown as LlmProxyService;
    const build = vi.fn(() => plan);
    expect(runProxyOf(undefined, build)).toBe(plan);
    expect(build).toHaveBeenCalledTimes(1);
  });

  it('regression: with a transport the plan proxy is never built', () => {
    const build = vi.fn(() => ({}) as LlmProxyService);
    runProxyOf({ complete: async () => ({ content: '' }) }, build);
    expect(build).not.toHaveBeenCalled();
  });

  it('hands the transport the run messages the model port sent, and its answer back through the one choice reader', async () => {
    const asked: ModelRequest[] = [];
    const transport: ModelTransport = {
      complete: async (request) => {
        asked.push(request);
        return { content: '', toolCalls: [{ id: 'c1', name: 'list_files', arguments: '{}' }], model: 'fake-model', usage: { inputTokens: 5, outputTokens: 2 } };
      },
    };
    const messages = [
      { role: 'user' as const, content: 'hi' },
      { role: 'assistant' as const, content: '', toolCalls: [{ id: 'c0', name: 'read_file', arguments: '{"path":"a"}' }] },
      { role: 'tool' as const, content: 'ok', toolCallId: 'c0' },
    ];
    const result = await proxyOf(transport).complete({ messages: messages.map(toGatewayMessage), model: 'fake-model', modelStrict: true, role: 'code' } as never);
    expect(asked[0]).toMatchObject({ messages, model: 'fake-model', strict: true, role: 'code' });
    expect(result.resolvedModel).toBe('fake-model');
    expect(result.usage).toMatchObject({ promptTokens: 5, completionTokens: 2, totalTokens: 7 });
    const choice = await readProxyChoice(result);
    expect(choice.toolCalls).toEqual([{ id: 'c1', type: 'function', function: { name: 'list_files', arguments: '{}' } }]);
    expect(choice.finishReason).toBe('tool_calls');
  });

  it('reads no tools when the request carries none', async () => {
    const asked: ModelRequest[] = [];
    await proxyOf({ complete: async (request) => { asked.push(request); return { content: 'ok' }; } }).complete({ messages: [] } as never);
    expect(asked[0]).toEqual({ messages: [] });
  });

  it('regression: a gateway row with no content (an assistant row that only calls tools) reaches the transport as empty text', async () => {
    const asked: ModelRequest[] = [];
    const transport: ModelTransport = { complete: async (request) => { asked.push(request); return { content: 'ok' }; } };
    await proxyOf(transport).complete({ messages: [{ role: 'assistant', content: null, tool_calls: [{ id: 'c0', type: 'function', function: { name: 'list_files', arguments: '{}' } }] }] } as never);
    expect(asked[0]!.messages[0]).toEqual({ role: 'assistant', content: '', toolCalls: [{ id: 'c0', name: 'list_files', arguments: '{}' }] });
  });
});
