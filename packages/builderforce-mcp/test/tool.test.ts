import { describe, expect, it } from 'vitest';
import {
  fromMcp, normalizeInputSchema, toAnthropic, toMcp, toOpenAI, toToolEntry,
  type McpToolEntry, type RelayToolEntry,
} from '../src/tool.js';
import { CONNECTOR_EXTENSION_ID, decodeConnectorTool, encodeConnectorTool } from '../src/connectorCatalog.js';
import { isRemoteMcpEndpoint } from '../src/endpoint.js';
import { listMcpToolPages } from '../src/toolPages.js';

describe('normalizeInputSchema', () => {
  it('defaults to an empty object schema', () => {
    expect(normalizeInputSchema()).toEqual({ type: 'object' });
    expect(normalizeInputSchema({})).toEqual({ type: 'object' });
  });
  it('forces type object and drops $schema', () => {
    expect(normalizeInputSchema({ $schema: 'http://json-schema.org/draft-07/schema#', type: 'string' })).toEqual({ type: 'object' });
  });
  it('keeps properties, required and other constraints', () => {
    const out = normalizeInputSchema({ properties: { a: { type: 'string' } }, required: ['a'], additionalProperties: false });
    expect(out).toEqual({ type: 'object', properties: { a: { type: 'string' } }, required: ['a'], additionalProperties: false });
  });
  it('drops malformed properties / required', () => {
    expect(normalizeInputSchema({ properties: [1], required: 'a' })).toEqual({ type: 'object' });
    expect(normalizeInputSchema({ properties: null, required: ['a', 1] })).toEqual({ type: 'object' });
  });
});

describe('toMcp', () => {
  const entry: McpToolEntry = {
    name: 'workspace__search', title: 'Search', description: 'find', effect: 'read',
    inputSchema: { type: 'object', properties: { q: { type: 'string' } } }, surfaces: ['workspace'],
  };
  it('projects an McpToolEntry with title and a read-only hint', () => {
    expect(toMcp(entry)).toEqual({
      name: 'workspace__search', title: 'Search', description: 'find', inputSchema: entry.inputSchema, annotations: { readOnlyHint: true },
    });
  });
  it('omits the title when absent and marks a write as not read-only', () => {
    const { title: _t, ...rest } = entry;
    const out = toMcp({ ...rest, effect: 'write' });
    expect('title' in out).toBe(false);
    expect(out.annotations.readOnlyHint).toBe(false);
  });
  it('normalises a relay entry parameters into an input schema', () => {
    const relay: RelayToolEntry = { extensionId: 'x', tool: 't', name: 'n', description: 'd', parameters: { $schema: 's', properties: {} }, mutates: false };
    expect(toMcp(relay)).toEqual({ name: 'n', description: 'd', inputSchema: { type: 'object', properties: {} }, annotations: { readOnlyHint: true } });
  });
});

describe('fromMcp', () => {
  it('maps readOnlyHint to an effect: absent -> external, true -> read, false -> write', () => {
    const base = { name: 'n', inputSchema: {} };
    expect(fromMcp(base).effect).toBe('external');
    expect(fromMcp({ ...base, annotations: { readOnlyHint: true } }).effect).toBe('read');
    expect(fromMcp({ ...base, annotations: { readOnlyHint: false } }).effect).toBe('write');
  });
  it('defaults description and surfaces, keeps title when given', () => {
    expect(fromMcp({ name: 'n', inputSchema: {} })).toEqual({
      name: 'n', description: '', inputSchema: { type: 'object' }, effect: 'external', surfaces: [],
    });
    expect(fromMcp({ name: 'n', title: 'T', description: 'd', inputSchema: {} }, ['s']).title).toBe('T');
  });
});

describe('toToolEntry', () => {
  it('returns an McpToolEntry as is', () => {
    const entry: McpToolEntry = { name: 'n', description: 'd', inputSchema: { type: 'object' }, effect: 'read', surfaces: [] };
    expect(toToolEntry(entry)).toBe(entry);
  });
  it('maps a relay entry: mutates undefined -> external, true -> write, false -> read', () => {
    const relay = { extensionId: 'x', tool: 't', name: 'n', description: 'd', parameters: {} };
    expect(toToolEntry(relay).effect).toBe('external');
    expect(toToolEntry({ ...relay, mutates: true }).effect).toBe('write');
    expect(toToolEntry({ ...relay, mutates: false }).effect).toBe('read');
    expect(toToolEntry(relay).surfaces).toEqual([]);
  });
});

describe('toOpenAI / toAnthropic', () => {
  it('toOpenAI takes inputSchema or parameters', () => {
    expect(toOpenAI({ name: 'n', description: 'd', inputSchema: { a: 1 } })).toEqual({ type: 'function', function: { name: 'n', description: 'd', parameters: { a: 1 } } });
    expect(toOpenAI({ name: 'n', description: 'd', parameters: { b: 2 } }).function.parameters).toEqual({ b: 2 });
  });
  it('toAnthropic renames inputSchema and omits an absent description', () => {
    expect(toAnthropic({ name: 'n', description: 'd', inputSchema: { a: 1 } })).toEqual({ name: 'n', description: 'd', input_schema: { a: 1 } });
    expect('description' in toAnthropic({ name: 'n', inputSchema: {} })).toBe(false);
  });
});

describe('connector tool address', () => {
  it('round-trips connector key and action key', () => {
    expect(CONNECTOR_EXTENSION_ID).toBe('connector');
    expect(encodeConnectorTool('github', 'issues.create')).toBe('github::issues.create');
    expect(decodeConnectorTool('github::issues.create')).toEqual({ connectorKey: 'github', actionKey: 'issues.create' });
  });
  it('splits on the FIRST separator only', () => {
    expect(decodeConnectorTool('a::b::c')).toEqual({ connectorKey: 'a', actionKey: 'b::c' });
  });
  it('is null without a connector key or an action key', () => {
    expect(decodeConnectorTool('no-separator')).toBeNull();
    expect(decodeConnectorTool('::x')).toBeNull();
    expect(decodeConnectorTool('x::')).toBeNull();
  });
});

describe('isRemoteMcpEndpoint', () => {
  it('accepts https URLs and trims whitespace', () => {
    expect(isRemoteMcpEndpoint('https://mcp.example.com/mcp')).toBe(true);
    expect(isRemoteMcpEndpoint('  HTTPS://mcp.example.com  ')).toBe(true);
  });
  it('rejects http, credentials, blanks and malformed URLs', () => {
    for (const bad of ['http://mcp.example.com', 'https://u:p@mcp.example.com', 'https://u@mcp.example.com', '', 'https://', 'https://a b', 'ftp://x.com', 'mcp.example.com']) {
      expect(isRemoteMcpEndpoint(bad), bad).toBe(false);
    }
  });
});

describe('listMcpToolPages', () => {
  it('concatenates pages until there is no cursor', async () => {
    const pages = [{ tools: [1, 2], nextCursor: 'c1' }, { tools: [3], nextCursor: 'c2' }, { tools: [4] }];
    const cursors: Array<string | undefined> = [];
    let i = 0;
    const out = await listMcpToolPages(async (cursor) => { cursors.push(cursor); return pages[i++]!; });
    expect(out).toEqual([1, 2, 3, 4]);
    expect(cursors).toEqual([undefined, 'c1', 'c2']);
  });
  it('stops on an empty or non-string cursor', async () => {
    expect(await listMcpToolPages(async () => ({ tools: [1], nextCursor: '' }))).toEqual([1]);
    expect(await listMcpToolPages(async () => ({ tools: [1], nextCursor: 5 }))).toEqual([1]);
  });
  it('throws on a repeated cursor', async () => {
    await expect(listMcpToolPages(async () => ({ tools: [], nextCursor: 'same' }))).rejects.toThrow('repeated a tools/list cursor');
  });
  it('throws after 20 pages', async () => {
    let n = 0;
    await expect(listMcpToolPages(async () => ({ tools: [], nextCursor: `c${n++}` }))).rejects.toThrow('exceeded 20 pages');
    expect(n).toBe(20);
  });
});
