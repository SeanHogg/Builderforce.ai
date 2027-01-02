import { createReadStream, statSync } from 'node:fs';
import { createRequire } from 'node:module';
import { Readable } from 'node:stream';
import { it, expect } from 'vitest';
import { BFI_ENGINE_BASE_URL } from '@seanhogg/builderforce-local-inference';
import { localTransport } from '../localFirstTransport';
import { streamChatCompletion, type ChatCompletionMessage, type BrainToolSpec } from '../streamChatCompletion';
import { bfiChunks } from './bfiChunks';
import type { BfiEngineInstance } from './bfiEngine';
import { pageEnginesFetch } from './fetchShim';

const { BFI_SMOKE_MODULE, BFI_SMOKE_ADDON, BFI_GOLDEN_GGUF } = process.env;

// Opt-in. Test a local build without replacing the packaged addon. No model-selected path is opened.
it.skipIf(!BFI_SMOKE_MODULE)('streams both Qwen4 calls and correlates reversed results by ID', async () => {
  if (!BFI_SMOKE_MODULE || !BFI_SMOKE_ADDON || !BFI_GOLDEN_GGUF) throw new Error('Supply the native module, addon and main shard');
  const native = createRequire(import.meta.url)(BFI_SMOKE_MODULE).loadBfiNode(BFI_SMOKE_ADDON);
  const engine: BfiEngineInstance = await native.BfiEngine.create({ backend: 'cpu' });
  const file = createReadStream(BFI_GOLDEN_GGUF);
  try {
    await engine.load(Readable.toWeb(file) as ReadableStream<Uint8Array>, statSync(BFI_GOLDEN_GGUF).size,
      undefined, { modelPath: BFI_GOLDEN_GGUF, expertMemory: '2GiB' });
    const baseUrl = BFI_ENGINE_BASE_URL;
    const transport = localTransport({ baseUrl }, pageEnginesFetch([{
      runtime: 'bfi', baseUrl, probe: async () => null, invalidate() {},
      async chatCompletions(body, signal) {
        const request = { ...body, temperature: 0, chat_template_kwargs: { enable_thinking: false } };
        return bfiChunks(engine, JSON.stringify(request), signal, e => e, new Set());
      },
    }]));
    const messages: ChatCompletionMessage[] = [{
      role: 'user',
      content: 'Call read_file twice in parallel, once for a.txt and once for b.txt. After receiving both results, reply with only their contents in filename order, separated by a space.',
    }];
    const tools: BrainToolSpec[] = [{ type: 'function', function: {
      name: 'read_file', description: 'Read one file by path',
      parameters: { type: 'object', properties: { path: { type: 'string' } }, required: ['path'] },
    } }];
    const next = () => streamChatCompletion({ transport, model: 'qwen4', messages, tools, maxTokens: 128, idleTimeoutMs: 600_000 });
    const { toolCalls } = await next();
    expect(toolCalls).toHaveLength(2);
    expect(new Set(toolCalls.map(c => c.id)).size).toBe(2);
    const paths = toolCalls.map(c => {
      expect(c.id).toBeTruthy();
      expect(c.name).toBe('read_file');
      const args = JSON.parse(c.args);
      expect(Object.keys(args)).toEqual(['path']);
      return args.path;
    });
    expect([...paths].sort()).toEqual(['a.txt', 'b.txt']);
    messages.push({ role: 'assistant', content: '', tool_calls: toolCalls.map(c => ({
      id: c.id, type: 'function', function: { name: c.name, arguments: c.args },
    })) });
    messages.push(...toolCalls.map((c, i) => ({
      role: 'tool' as const, tool_call_id: c.id, content: paths[i] === 'a.txt' ? 'RED' : 'BLUE',
    })).reverse());
    const answer = await next();
    expect(answer.toolCalls).toHaveLength(0);
    expect(answer.text.trim()).toBe('RED BLUE');
  } finally {
    file.destroy();
    engine.dispose?.();
  }
}, 900_000);
