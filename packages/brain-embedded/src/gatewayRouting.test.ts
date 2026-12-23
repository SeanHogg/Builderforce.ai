import { describe, expect, it } from 'vitest';
import { readGatewayRouting } from './gatewayRouting';
import { completionInterruption } from './finishReason';

describe('readGatewayRouting', () => {
  it('regression: reads the output ceiling from a stream terminal frame', () => {
    const routing = readGatewayRouting({ _builderforce: { failovers: [], traceId: 't1', maxTokens: 3_200 } });
    expect(routing).toEqual({ failovers: [], traceId: 't1', maxTokens: 3_200 });
  });

  it('regression: reads the output ceiling from a JSON envelope that names no failovers (guest answer)', () => {
    const routing = readGatewayRouting({ choices: [], _builderforce: { guest: true, remaining: 4, limit: 10, maxTokens: 3_200 } });
    expect(routing).toEqual({ failovers: [], maxTokens: 3_200 });
  });

  it('regression: a JSON answer cut at that ceiling reads as truncated', () => {
    const gateway = readGatewayRouting({ _builderforce: { maxTokens: 3_200 } });
    expect(completionInterruption({ finishReason: 'tool_calls', usage: { completion: 3_200 }, gateway })).toBe('truncated');
  });

  it('regression: a later maxTokens-only block keeps the failovers already read', () => {
    const first = readGatewayRouting({ _builderforce: { failovers: [{ model: 'a', vendor: 'v', code: 429 }], traceId: 't1' } });
    const merged = readGatewayRouting({ _builderforce: { maxTokens: 3_200 } }, first);
    expect(merged).toEqual({ failovers: [{ model: 'a', vendor: 'v', code: 429 }], traceId: 't1', maxTokens: 3_200 });
    // A block naming nothing leaves the routing as it was.
    expect(readGatewayRouting({ choices: [] }, merged)).toBe(merged);
  });

  it('carries no routing when the block is missing, or names neither failovers nor a ceiling', () => {
    expect(readGatewayRouting({ choices: [] })).toBeUndefined();
    expect(readGatewayRouting({ _builderforce: { guest: true } })).toBeUndefined();
    expect(readGatewayRouting({ _builderforce: { maxTokens: 0 } })).toBeUndefined();
  });

  it('keeps failovers and candidates, dropping malformed entries', () => {
    const routing = readGatewayRouting({
      _builderforce: { failovers: [{ model: 'a', vendor: 'v', code: 429 }, null, { vendor: 'x' }], candidates: ['a', 3, 'b'] },
    });
    expect(routing).toEqual({ failovers: [{ model: 'a', vendor: 'v', code: 429 }], candidates: ['a', 'b'] });
  });
});
