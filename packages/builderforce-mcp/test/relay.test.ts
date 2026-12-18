import { describe, expect, it, vi } from 'vitest';
import {
  MCP_CALL_PATH, MCP_CATALOG_TTL_MS, PLATFORM_EXTENSION_ID,
  createMcpCatalogCache, createMcpRelay, mcpCallRequest, mcpCatalogPath, platformWireToolName,
  readMcpRelayCatalog, relayDispatchCatalog, relayModelText, toRelayModelTool,
} from '../src/relay.js';
import type { RelayToolEntry } from '../src/tool.js';

const entry = (over: Partial<RelayToolEntry> = {}): RelayToolEntry => ({
  extensionId: 'ext', tool: 't', name: 'ext__t', description: 'd', parameters: { type: 'object' }, ...over,
});

describe('constants', () => {
  it('pin the relay contract', () => {
    expect(PLATFORM_EXTENSION_ID).toBe('builtin');
    expect(MCP_CALL_PATH).toBe('/llm/v1/mcp/call');
    expect(MCP_CATALOG_TTL_MS).toBe(60_000);
  });
});

describe('platformWireToolName', () => {
  it('advertises a builtin tool under the platform source', () => {
    expect(platformWireToolName({ extensionId: 'builtin', tool: 'tasks.list' })).toBe('platform__tasks_list');
  });
  it('is undefined for another extension', () => {
    expect(platformWireToolName({ extensionId: 'remote', tool: 'tasks.list' })).toBeUndefined();
  });
  it('is undefined (not a throw) when the name cannot be advertised', () => {
    expect(platformWireToolName({ extensionId: 'builtin', tool: '' })).toBeUndefined();
    expect(platformWireToolName({ extensionId: 'builtin', tool: `tasks.${'a'.repeat(64)}` })).toBeUndefined();
  });
});

describe('relayDispatchCatalog', () => {
  it('moves a unique legacy name to dispatch and keeps the canonical one as the wire name', () => {
    const [out] = relayDispatchCatalog([entry({ legacyName: 'mcp_abc_t' })]);
    expect(out).toMatchObject({ name: 'mcp_abc_t', wireName: 'ext__t', legacyName: 'mcp_abc_t' });
  });

  it('leaves entries alone when a legacy spelling is shared by two tools', () => {
    const a = entry({ tool: 'a', name: 'ext__a', legacyName: 'mcp_x_same' });
    const b = entry({ tool: 'b', name: 'ext__b', legacyName: 'mcp_x_same' });
    expect(relayDispatchCatalog([a, b])).toEqual([a, b]);
  });

  it('leaves an entry alone when its legacy spelling is also an advertised name', () => {
    const a = entry({ name: 'ext__t', legacyName: 'other' });
    const b = entry({ tool: 'o', name: 'other' });
    expect(relayDispatchCatalog([a, b])).toEqual([a, b]);
  });

  it('derives the wire name of a first-party tool when the gateway sent none', () => {
    const [out] = relayDispatchCatalog([entry({ extensionId: 'builtin', tool: 'tasks.list', name: 'tasks.list' })]);
    expect(out).toMatchObject({ name: 'tasks.list', wireName: 'platform__tasks_list' });
  });

  it('adds nothing when the first-party name is already canonical', () => {
    const e = entry({ extensionId: 'builtin', tool: 'tasks.list', name: 'platform__tasks_list' });
    expect(relayDispatchCatalog([e])[0]).toBe(e);
  });

  it('does not derive a wire name for a third-party tool', () => {
    const e = entry();
    expect(relayDispatchCatalog([e])[0]).toBe(e);
  });

  it('does not derive a wire name for a first-party tool that has a legacy name', () => {
    const e = entry({ extensionId: 'builtin', tool: 'tasks.list', name: 'platform__tasks_list', legacyName: 'platform__tasks_list' });
    expect(relayDispatchCatalog([e])[0]).toBe(e);
  });

  it('is empty for an empty catalog', () => {
    expect(relayDispatchCatalog([])).toEqual([]);
  });
});

describe('mcpCatalogPath / mcpCallRequest', () => {
  it('builds the catalog path with optional surface and canonical names', () => {
    expect(mcpCatalogPath()).toBe('/llm/v1/mcp/tools');
    expect(mcpCatalogPath('workspace')).toBe('/llm/v1/mcp/tools?surface=workspace');
    expect(mcpCatalogPath(undefined, 'canonical')).toBe('/llm/v1/mcp/tools?names=canonical');
    expect(mcpCatalogPath('a b&c', 'canonical')).toBe('/llm/v1/mcp/tools?surface=a%20b%26c&names=canonical');
  });
  it('builds a JSON POST for a call', () => {
    const call = { extensionId: 'e', tool: 't', arguments: { a: 1 } };
    expect(mcpCallRequest(call)).toEqual({ method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(call) });
  });
});

describe('toRelayModelTool / relayModelText', () => {
  it('projects a model tool and asks approval for a mutating or unknown tool', () => {
    const out = toRelayModelTool(entry({ description: 'S', parameters: { type: 'object' } }));
    expect(out).toEqual({
      extensionId: 'ext', tool: 't', name: 'ext__t',
      modelTool: { type: 'function', function: { name: 'ext__t', description: 'S', parameters: { type: 'object' } } },
      approvalRequired: true,
    });
    expect(toRelayModelTool(entry({ mutates: false })).approvalRequired).toBe(false);
  });
  it('carries legacyName only when it differs from name', () => {
    expect(toRelayModelTool(entry({ legacyName: 'old' })).legacyName).toBe('old');
    expect('legacyName' in toRelayModelTool(entry({ legacyName: 'ext__t' }))).toBe(false);
  });
  it('relayModelText: strings as-is, values as JSON, unserialisable as {}', () => {
    expect(relayModelText('hi')).toBe('hi');
    expect(relayModelText({ id: 3 })).toBe('{"id":3}');
    expect(relayModelText(undefined)).toBe('{}');
    expect(relayModelText(() => 1)).toBe('{}');
  });
});

describe('readMcpRelayCatalog (relay error mapping)', () => {
  const res = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

  it('returns the tools array', async () => {
    expect(await readMcpRelayCatalog(res({ tools: [entry()] }))).toEqual([entry()]);
  });
  it('is empty when tools is missing or not an array', async () => {
    expect(await readMcpRelayCatalog(res({}))).toEqual([]);
    expect(await readMcpRelayCatalog(res({ tools: 'x' }))).toEqual([]);
  });
  it('maps a non-OK response to the default message with its status', async () => {
    await expect(readMcpRelayCatalog(res({}, 503))).rejects.toThrow('tool catalog unavailable (HTTP 503)');
  });
  it('maps a non-OK response through the caller failure mapper', async () => {
    await expect(readMcpRelayCatalog(res({}, 401), (s) => `sign in again (${s})`)).rejects.toThrow('sign in again (401)');
  });
});

describe('createMcpRelay', () => {
  const makeFetch = (body: unknown = { tools: [] }, status = 200) =>
    vi.fn(async (_url: string, _init: RequestInit) => new Response(JSON.stringify(body), { status }));

  it('lists with a bearer token, a trimmed base url and the catalog path', async () => {
    const fetch = makeFetch({ tools: [entry()] });
    const relay = createMcpRelay({ baseUrl: 'https://api.example.com//', token: 'tok', fetch, catalogNames: 'canonical' });
    expect(await relay.list('workspace')).toEqual([entry()]);
    const [url, init] = fetch.mock.calls[0]!;
    expect(url).toBe('https://api.example.com/llm/v1/mcp/tools?surface=workspace&names=canonical');
    expect(init.headers).toEqual({ Accept: 'application/json', Authorization: 'Bearer tok' });
    expect(init.signal).toBeUndefined();
  });

  it('sends no Authorization header without a token', async () => {
    for (const token of [undefined, null, '']) {
      const fetch = makeFetch();
      await createMcpRelay({ baseUrl: 'https://x', token, fetch }).list();
      expect(fetch.mock.calls[0]![1].headers).toEqual({ Accept: 'application/json' });
    }
  });

  it('call POSTs the call to the relay path and returns the raw response', async () => {
    const fetch = makeFetch({ result: 1 });
    const relay = createMcpRelay({ baseUrl: 'https://x', token: 't', fetch });
    const response = await relay.call({ extensionId: 'e', tool: 'tool', arguments: { a: 1 } });
    expect(await response.json()).toEqual({ result: 1 });
    const [url, init] = fetch.mock.calls[0]!;
    expect(url).toBe('https://x/llm/v1/mcp/call');
    expect(init.method).toBe('POST');
    expect(init.body).toBe(JSON.stringify({ extensionId: 'e', tool: 'tool', arguments: { a: 1 } }));
    expect(init.headers).toEqual({ Accept: 'application/json', Authorization: 'Bearer t', 'Content-Type': 'application/json' });
  });

  it('host headers win over the defaults', async () => {
    const fetch = makeFetch();
    await createMcpRelay({ baseUrl: 'https://x', token: 't', fetch, headers: { Authorization: 'Custom', 'X-Host': '1' } }).list();
    expect(fetch.mock.calls[0]![1].headers).toEqual({ Accept: 'application/json', Authorization: 'Custom', 'X-Host': '1' });
  });

  it('adds an abort signal when a timeout is set', async () => {
    const fetch = makeFetch();
    await createMcpRelay({ baseUrl: 'https://x', fetch, timeoutMs: 5_000 }).list();
    expect(fetch.mock.calls[0]![1].signal).toBeInstanceOf(AbortSignal);
  });

  it('list surfaces a failed catalog through the mapper', async () => {
    const relay = createMcpRelay({ baseUrl: 'https://x', fetch: makeFetch({}, 500) });
    await expect(relay.list(undefined, (s) => `down ${s}`)).rejects.toThrow('down 500');
  });
});

describe('createMcpCatalogCache', () => {
  it('serves one load per key inside the TTL', async () => {
    let t = 1_000;
    const cache = createMcpCatalogCache<string>(() => t);
    const load = vi.fn(async () => 'v');
    expect(await cache.get('k', load)).toBe('v');
    t += MCP_CATALOG_TTL_MS - 1;
    expect(await cache.get('k', load)).toBe('v');
    expect(load).toHaveBeenCalledTimes(1);
  });

  it('reloads at the TTL boundary', async () => {
    let t = 0;
    const cache = createMcpCatalogCache<number>(() => t);
    let n = 0;
    const load = async () => ++n;
    expect(await cache.get('k', load)).toBe(1);
    t = MCP_CATALOG_TTL_MS;
    expect(await cache.get('k', load)).toBe(2);
  });

  it('reloads when the scope key changes', async () => {
    const cache = createMcpCatalogCache<string>(() => 0);
    const load = vi.fn(async () => 'v');
    await cache.get('user-a', load);
    await cache.get('user-b', load);
    expect(load).toHaveBeenCalledTimes(2);
  });

  it('collapses concurrent reads of one key into one load', async () => {
    const cache = createMcpCatalogCache<string>(() => 0);
    let resolve!: (v: string) => void;
    const load = vi.fn(() => new Promise<string>((r) => { resolve = r; }));
    const a = cache.get('k', load);
    const b = cache.get('k', load);
    resolve('v');
    expect(await a).toBe('v');
    expect(await b).toBe('v');
    expect(load).toHaveBeenCalledTimes(1);
  });

  it('does not keep a failed load: the next read retries', async () => {
    const cache = createMcpCatalogCache<string>(() => 0);
    await expect(cache.get('k', async () => { throw new Error('boom'); })).rejects.toThrow('boom');
    expect(await cache.get('k', async () => 'ok')).toBe('ok');
  });

  it('clear drops the cached catalog', async () => {
    const cache = createMcpCatalogCache<string>(() => 0);
    const load = vi.fn(async () => 'v');
    await cache.get('k', load);
    cache.clear();
    await cache.get('k', load);
    expect(load).toHaveBeenCalledTimes(2);
  });
});
