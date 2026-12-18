import { describe, expect, it } from 'vitest';
import { advertiseName, legacyExtensionToolName, resolveName, toolWireNameCodec } from '../src/naming.js';

describe('advertiseName', () => {
  it('keeps a plain identifier tool as-is under its source', () => {
    expect(advertiseName('workspace', 'search')).toBe('workspace__search');
    expect(advertiseName('workspace', 'git_history')).toBe('workspace__git_history');
  });

  it('spells a first-party platform id `area.action` as `area_action`', () => {
    expect(advertiseName('platform', 'tasks.list')).toBe('platform__tasks_list');
  });

  it('dashes underscores in the platform area so the first `_` stays the separator', () => {
    expect(advertiseName('platform', 'crm_deals.list')).toBe('platform__crm-deals_list');
    expect(advertiseName('platform', 'crm_deals.list_all')).toBe('platform__crm-deals_list_all');
  });

  it('hex-escapes a platform tool that is not an `area.action` id', () => {
    expect(advertiseName('platform', 'ping')).toBe('platform__encoded-70696e67');
  });

  it('hex-escapes a dotted tool of any other source', () => {
    expect(advertiseName('mcp', 'a.b')).toBe('mcp__encoded-612e62');
  });

  it('hex-escapes a tool that already looks like an escape, and one with a double underscore', () => {
    expect(advertiseName('mcp', 'encoded-x')).toBe(`mcp__encoded-${Buffer.from('encoded-x').toString('hex')}`);
    expect(advertiseName('mcp', 'a__b')).toBe(`mcp__encoded-${Buffer.from('a__b').toString('hex')}`);
  });

  it('hex-escapes the source too when it is not an identifier', () => {
    expect(advertiseName('my.src', 'x')).toBe(`encoded-${Buffer.from('my.src').toString('hex')}__x`);
  });

  it('encodes non-ASCII as UTF-8 bytes', () => {
    expect(advertiseName('mcp', 'café')).toBe(`mcp__encoded-${Buffer.from('café').toString('hex')}`);
  });

  it('rejects an empty source or tool', () => {
    expect(() => advertiseName('', 'x')).toThrow('An MCP name requires a source and tool');
    expect(() => advertiseName('x', '')).toThrow('An MCP name requires a source and tool');
  });

  it('rejects a lone surrogate (it would resolve to a different tool)', () => {
    expect(() => advertiseName('mcp', '\uD800')).toThrow('Invalid Unicode in MCP name');
  });

  it('allows exactly 64 characters and rejects 65', () => {
    expect(advertiseName('workspace', 'a'.repeat(53))).toHaveLength(64);
    expect(() => advertiseName('workspace', 'a'.repeat(54))).toThrow('MCP name exceeds 64 characters');
  });
});

describe('resolveName', () => {
  const roundTrips: Array<[string, string]> = [
    ['workspace', 'search'],
    ['workspace', 'git_history'],
    ['platform', 'tasks.list'],
    ['platform', 'crm_deals.list'],
    ['platform', 'crm_deals.list_all'],
    ['platform', 'tasks.list-all'],
    ['platform', 'ping'],
    ['mcp', 'a.b'],
    ['mcp', 'a__b'],
    ['mcp', 'encoded-x'],
    ['mcp', 'café'],
    ['my.src', 'x'],
  ];

  it.each(roundTrips)('round-trips %s / %s (dotted id <-> advertised name)', (source, tool) => {
    expect(resolveName(advertiseName(source, tool))).toEqual({ source, tool });
  });

  it('returns null without a separator or with an empty half', () => {
    expect(resolveName('nodoubleunderscore')).toBeNull();
    expect(resolveName('__x')).toBeNull();
    expect(resolveName('x__')).toBeNull();
    expect(resolveName('')).toBeNull();
  });

  it('returns null with more than one separator', () => {
    expect(resolveName('a__b__c')).toBeNull();
  });

  it('returns null above 64 characters', () => {
    expect(resolveName(`workspace__${'a'.repeat(54)}`)).toBeNull();
  });

  it('returns null for malformed or non-canonical escapes', () => {
    expect(resolveName('mcp__encoded-ZZ')).toBeNull();
    expect(resolveName('mcp__encoded-6')).toBeNull();
    // decodes to `a`, whose canonical spelling is `mcp__a`
    expect(resolveName('mcp__encoded-61')).toBeNull();
    // invalid UTF-8 (lone continuation byte)
    expect(resolveName('mcp__encoded-80')).toBeNull();
  });

  it('returns null for a platform name that is not the canonical spelling', () => {
    expect(resolveName('platform__tasks.list')).toBeNull();
  });
});

describe('legacyExtensionToolName', () => {
  it('shortens the extension id to 8 dash-free chars and sanitises the tool', () => {
    expect(legacyExtensionToolName('ab-cd-ef-12-34', 'search.docs')).toBe('mcp_abcdef12_search_docs');
  });
  it('keeps already-safe characters', () => {
    expect(legacyExtensionToolName('1234', 'get_item')).toBe('mcp_1234_get_item');
  });
});

describe('toolWireNameCodec', () => {
  it('is undefined with no wire names', () => {
    expect(toolWireNameCodec(['a'], undefined)).toBeUndefined();
    expect(toolWireNameCodec(['a'], [])).toBeUndefined();
  });

  it('maps both directions and passes unknown names through', () => {
    const codec = toolWireNameCodec(['a_b', 'c'], [{ name: 'a_b', wireName: 'a-b' }])!;
    expect(codec.toWire('a_b')).toBe('a-b');
    expect(codec.fromWire('a-b')).toBe('a_b');
    expect(codec.toWire('c')).toBe('c');
    expect(codec.fromWire('c')).toBe('c');
  });

  it('rewrites whole-name mentions in a prompt only', () => {
    const codec = toolWireNameCodec(['a_b'], [{ name: 'a_b', wireName: 'a-b' }])!;
    expect(codec.mapPrompt('use a_b now')).toBe('use a-b now');
    expect(codec.mapPrompt('use a_b, then a_b.')).toBe('use a-b, then a-b.');
    expect(codec.mapPrompt('xa_b a_bc a_b_c')).toBe('xa_b a_bc a_b_c');
  });

  it('drops a mapping whose wire name collides with a catalog name', () => {
    expect(toolWireNameCodec(['a_b', 'a-b'], [{ name: 'a_b', wireName: 'a-b' }])).toBeUndefined();
  });

  it('drops a name that is not in the catalog exactly once', () => {
    expect(toolWireNameCodec(['a_b', 'a_b'], [{ name: 'a_b', wireName: 'a-b' }])).toBeUndefined();
    expect(toolWireNameCodec([], [{ name: 'a_b', wireName: 'a-b' }])).toBeUndefined();
  });

  it('drops invalid dispatch ids and wire names', () => {
    expect(toolWireNameCodec(['a.b'], [{ name: 'a.b', wireName: 'a-b' }])).toBeUndefined();
    expect(toolWireNameCodec(['a_b'], [{ name: 'a_b', wireName: 'x'.repeat(65) }])).toBeUndefined();
    expect(toolWireNameCodec(['a_b'], [{ name: 'a_b', wireName: 'has space' }])).toBeUndefined();
  });

  it('drops BOTH sides of an ambiguous alias but keeps unambiguous mappings', () => {
    const codec = toolWireNameCodec(['one', 'two', 'three'], [
      { name: 'one', wireName: 'shared' },
      { name: 'two', wireName: 'shared' },
      { name: 'three', wireName: 'three-w' },
    ])!;
    expect(codec.toWire('one')).toBe('one');
    expect(codec.toWire('two')).toBe('two');
    expect(codec.toWire('three')).toBe('three-w');
    expect(codec.fromWire('shared')).toBe('shared');
  });

  it('drops a name listed twice with different aliases', () => {
    expect(toolWireNameCodec(['one'], [{ name: 'one', wireName: 'w1' }, { name: 'one', wireName: 'w2' }])).toBeUndefined();
  });
});
