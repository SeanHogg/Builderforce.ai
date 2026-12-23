import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const reported = vi.hoisted(() => vi.fn());
vi.mock('../observability/caughtErrorReporter', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  reportCaughtError: reported,
}));

import {
  EMPTY_TOOL_ARGUMENTS,
  isCachedWireReady,
  parseToolCallArguments,
  repairToolCallArguments,
  toolCallArgumentsJson,
  withObjectToolCallArguments,
} from './toolCallArguments';
import { openAiToAnthropicMessage } from './anthropicMessagesBridge';
import { buildOllamaChatBody } from './vendors/ollama';
import { buildOpenAIChatBody, type VendorCallParams, type VendorModule } from './vendors/types';
import type { ChatMessageLike } from './messageShapeSanitizer';
import { openRouterModule } from './vendors/openrouter';
import { googleAiModule } from './vendors/googleai';
import { buildResponsesBody } from './vendors/responsesApi';
import { toAnthropicRequest } from './vendors/anthropic/translate';

// ---------------------------------------------------------------------------
// A tool call whose arguments never parsed is declined by the run loop, but its RAW
// string stays in the history replayed on every later turn. Strict upstreams 400 the
// whole request on non-JSON `function.arguments` — the OpenRouter nemotron `:free`
// 400s that followed the malformed `canvas_write_build_file` on 2026-12-22.
// ---------------------------------------------------------------------------

const BROKEN = '{"path": "index.html", "content": "<h1>Merry\n';
const VALID = '{"path":"index.html"}';
const DECLINED = "This tool call's arguments were not valid JSON, so it was NOT executed. Re-issue it with strictly valid JSON.";

type Msg = VendorCallParams['messages'][number];

function history(): Msg[] {
  return [
    { role: 'user', content: 'build a christmas site' },
    {
      role: 'assistant',
      content: null,
      tool_calls: [
        { id: 'bad', type: 'function', function: { name: 'canvas_write_build_file', arguments: BROKEN } },
        { id: 'good', type: 'function', function: { name: 'canvas_read_build_file', arguments: VALID } },
      ],
    },
    { role: 'tool', tool_call_id: 'bad', content: DECLINED },
    { role: 'tool', tool_call_id: 'good', content: 'ok' },
    { role: 'user', content: 'continue' },
  ] as unknown as Msg[];
}

type CallLike = { id: string; function: { name: string; arguments: string } };
const callsOf = (messages: unknown[]): CallLike[] =>
  ((messages[1] as { tool_calls: CallLike[] }).tool_calls);

beforeEach(() => reported.mockClear());
afterEach(() => vi.unstubAllGlobals());

describe('wire-ready cache and repair report', () => {
  it('remembers a verified call object, so the next candidate does not re-parse it', () => {
    const input = history();
    const good = callsOf(input)[1]!;
    expect(isCachedWireReady(good)).toBe(false);
    const first = repairToolCallArguments(input as unknown as ChatMessageLike[]) as unknown[];
    expect(isCachedWireReady(good)).toBe(true);
    // Not cached: the broken original. Cached: the repaired copy that replaced it.
    expect(isCachedWireReady(callsOf(input)[0]!)).toBe(false);
    const parse = vi.spyOn(JSON, 'parse');
    let out: unknown[] = [];
    try {
      out = repairToolCallArguments(input as unknown as ChatMessageLike[]) as unknown[];
      // The next candidate reuses the SAME repaired copy, with no parse of either call.
      expect(parse).not.toHaveBeenCalled();
    } finally {
      parse.mockRestore();
    }
    expect(callsOf(out)[0]).toBe(callsOf(first)[0]);
    expect(isCachedWireReady(callsOf(out)[0]!)).toBe(true);
    // A repaired history is wire-ready by construction: a second pass returns it by reference.
    expect(repairToolCallArguments(out as ChatMessageLike[])).toBe(out);
  });

  it('a cached call is not parsed again (JSON.parse is not called on the second pass)', () => {
    const clean = [{ role: 'assistant', tool_calls: [{ id: 'g', function: { name: 'x', arguments: VALID } }] }] as ChatMessageLike[];
    repairToolCallArguments(clean);
    const parse = vi.spyOn(JSON, 'parse');
    try {
      expect(repairToolCallArguments(clean)).toBe(clean);
      expect(parse).not.toHaveBeenCalled();
    } finally {
      parse.mockRestore();
    }
  });

  it('reports a repair once at warning level with id and tool name, never the arguments', () => {
    const input = history() as unknown as ChatMessageLike[];
    repairToolCallArguments(input);
    repairToolCallArguments(input); // the next cascade candidate: same broken call, no second report
    expect(reported).toHaveBeenCalledTimes(1);
    const [, details] = reported.mock.calls[0]!;
    expect(details).toMatchObject({ level: 'warning', operation: 'repairToolCallArguments', context: { calls: [{ id: 'bad', name: 'canvas_write_build_file' }] } });
    expect(JSON.stringify(reported.mock.calls[0])).not.toContain('Merry');
  });

  it('a clean history reports nothing', () => {
    repairToolCallArguments([{ role: 'user', content: 'hi' }]);
    expect(reported).not.toHaveBeenCalled();
  });
});

describe('object-shaped wires', () => {
  it('regression: Ollama native body sends object arguments, the broken one as {}', () => {
    const body = buildOllamaChatBody({ apiKey: 'k', model: 'qwen3.5', messages: history() });
    const calls = (body.messages as Array<{ tool_calls?: Array<{ id: string; function: { arguments: unknown } }> }>)[1]!.tool_calls!;
    expect(calls.find((c) => c.id === 'bad')!.function.arguments).toEqual({});
    expect(calls.find((c) => c.id === 'good')!.function.arguments).toEqual({ path: 'index.html' });
  });

  it('withObjectToolCallArguments returns the input by reference when no message has tool calls', () => {
    const plain = [{ role: 'user', content: 'hi' }] as ChatMessageLike[];
    expect(withObjectToolCallArguments(plain)).toBe(plain);
  });

  it('regression: the Anthropic Messages bridge turns array/scalar/non-JSON arguments into {}', () => {
    const msg = openAiToAnthropicMessage({
      choices: [{ message: { content: '', tool_calls: [
        { id: 'arr', function: { name: 'a', arguments: '[1,2]' } },
        { id: 'num', function: { name: 'b', arguments: '42' } },
        { id: 'bad', function: { name: 'c', arguments: BROKEN } },
        { id: 'ok', function: { name: 'd', arguments: VALID } },
      ] }, finish_reason: 'tool_calls' }],
    }, 'm', 'msg_1');
    const uses = (msg.content as Array<{ type: string; id: string; input: unknown }>).filter((b) => b.type === 'tool_use');
    expect(Object.fromEntries(uses.map((u) => [u.id, u.input]))).toEqual({ arr: {}, num: {}, bad: {}, ok: { path: 'index.html' } });
  });
});

describe('toolCallArguments helpers', () => {
  it('parseToolCallArguments returns the encoded object only', () => {
    expect(parseToolCallArguments(VALID)).toEqual({ path: 'index.html' });
    expect(parseToolCallArguments({ a: 1 })).toEqual({ a: 1 });
    expect(parseToolCallArguments(BROKEN)).toBeUndefined();
    expect(parseToolCallArguments('')).toBeUndefined();
    expect(parseToolCallArguments('[1,2]')).toBeUndefined();
    expect(parseToolCallArguments('42')).toBeUndefined();
    expect(parseToolCallArguments(undefined)).toBeUndefined();
  });

  it('toolCallArgumentsJson keeps a JSON-object string, re-encodes an object, else {}', () => {
    expect(toolCallArgumentsJson(VALID)).toBe(VALID);
    expect(toolCallArgumentsJson({ a: 1 })).toBe('{"a":1}');
    expect(toolCallArgumentsJson(BROKEN)).toBe(EMPTY_TOOL_ARGUMENTS);
    expect(toolCallArgumentsJson('')).toBe(EMPTY_TOOL_ARGUMENTS);
    expect(toolCallArgumentsJson(null)).toBe(EMPTY_TOOL_ARGUMENTS);
  });

  it('repairToolCallArguments returns the same reference when nothing needs fixing', () => {
    const clean = history().map((m, i) => (i === 1
      ? { ...m, tool_calls: [{ id: 'good', type: 'function', function: { name: 'x', arguments: VALID } }] }
      : m)) as unknown as Msg[];
    expect(repairToolCallArguments(clean as unknown as ChatMessageLike[])).toBe(clean);
  });

  it('repairToolCallArguments fixes only the broken call and keeps its paired tool result', () => {
    const input = history();
    const out = repairToolCallArguments(input as unknown as ChatMessageLike[]) as unknown[];
    expect(out).not.toBe(input);
    expect(callsOf(out)[0]).toMatchObject({ id: 'bad', function: { name: 'canvas_write_build_file', arguments: '{}' } });
    expect(callsOf(out)[1]).toBe(callsOf(input)[1]);
    expect(out[2]).toBe(input[2]);
    expect((out[2] as { content: string }).content).toBe(DECLINED);
    // The caller's history is not mutated.
    expect(callsOf(input)[0]!.function.arguments).toBe(BROKEN);
  });
});

describe('every vendor body', () => {
  it('regression: valid history goes out by reference (nothing allocated on the common path)', () => {
    const clean = [{ role: 'user', content: 'hi' }, { role: 'assistant', tool_calls: [{ id: 'g', type: 'function', function: { name: 'x', arguments: VALID } }] }] as unknown as Msg[];
    const body = buildOpenAIChatBody({ apiKey: 'k', model: '@cf/qwen/qwen3-30b-a3b-fp8', messages: clean });
    expect(body.messages).toBe(clean);
  });

  it('regression: a permissive (non-strict) model also gets the malformed arguments repaired', () => {
    const body = buildOpenAIChatBody({ apiKey: 'k', model: '@cf/qwen/qwen3-30b-a3b-fp8', messages: history() });
    expect(callsOf(body.messages as unknown[])[0]!.function.arguments).toBe('{}');
  });

  it.each([
    ['openrouter', openRouterModule, 'nvidia/nemotron-3-ultra-550b-a55b:free'],
    ['googleai', googleAiModule, 'gemini-2.5-flash-lite'],
  ] as Array<[string, VendorModule, string]>)('regression: %s receives valid JSON for a malformed tool call in history', async (_id, mod, model) => {
    const bodies: Array<{ messages: unknown[] }> = [];
    vi.stubGlobal('fetch', vi.fn(async (_url: unknown, init: RequestInit) => {
      bodies.push(JSON.parse(String(init.body)) as { messages: unknown[] });
      return new Response('mock rejection', { status: 400 });
    }));
    await expect(mod.call({ apiKey: 'test-only', model, messages: history() })).rejects.toThrow();
    const sent = bodies[0]!.messages;
    const calls = sent.flatMap((m) => ((m as { tool_calls?: CallLike[] }).tool_calls ?? []));
    for (const call of calls) expect(() => JSON.parse(call.function.arguments)).not.toThrow();
    expect(calls.find((c) => c.id === 'bad')!.function.arguments).toBe('{}');
    expect(calls.find((c) => c.id === 'good')!.function.arguments).toBe(VALID);
    // The declined call's explanation still reaches the model.
    expect(sent.some((m) => (m as { content?: unknown }).content === DECLINED)).toBe(true);
  });

  it('regression: the Responses body replays the malformed call as {}', () => {
    const body = buildResponsesBody({ apiKey: 'k', model: 'gpt-5.6-sol', messages: history() });
    const calls = (body.input as Array<{ type?: string; call_id?: string; arguments?: string }>).filter((i) => i.type === 'function_call');
    expect(calls.find((c) => c.call_id === 'bad')!.arguments).toBe('{}');
    expect(calls.find((c) => c.call_id === 'good')!.arguments).toBe(VALID);
  });

  it('regression: the Anthropic translation replays the malformed call with an empty input', () => {
    const req = toAnthropicRequest({ apiKey: 'k', model: 'claude-sonnet-5-5', messages: history() });
    const uses = req.messages.flatMap((m) => m.content).filter((b) => (b as { type?: string }).type === 'tool_use') as Array<{ id: string; input: unknown }>;
    expect(uses.find((u) => u.id === 'bad')!.input).toEqual({});
    expect(uses.find((u) => u.id === 'good')!.input).toEqual({ path: 'index.html' });
  });
});
