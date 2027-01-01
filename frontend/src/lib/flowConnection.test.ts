import { describe, expect, it } from 'vitest';
import { isSelfConnection } from './flowConnection';

describe('isSelfConnection', () => {
  it('tells an object wired to itself from one wired to another', () => {
    expect(isSelfConnection({ source: 'a', target: 'a', sourceHandle: null, targetHandle: null })).toBe(true);
    expect(isSelfConnection({ source: 'a', target: 'b', sourceHandle: null, targetHandle: null })).toBe(false);
  });

  it('is false when there is no source yet, so a drag in flight is not pre-judged', () => {
    expect(isSelfConnection({ source: '', target: '', sourceHandle: null, targetHandle: null })).toBe(false);
  });
});
