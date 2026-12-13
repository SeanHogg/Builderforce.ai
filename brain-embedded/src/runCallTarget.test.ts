import { describe, expect, it } from 'vitest';
import { callSignature, callTargetKey, isCacheAnswered, oneSpelling } from './runCallTarget';
import type { BrainTraceEvent } from './brainTriage';

const call = (label: string, args: unknown): BrainTraceEvent => ({ ts: '2026-01-01T00:00:00.000Z', category: 'tool', label, args });

describe('runCallTarget (split from runProgress)', () => {
  it('regression: one file, three spellings, one target', () => {
    expect(oneSpelling('./src/a.ts')).toBe('src/a.ts');
    expect(callTargetKey(call('read_file', { path: './src/a.ts' }))).toBe(callTargetKey(call('read_file', { path: 'src\\a.ts' })));
  });

  it('regression: same tool and arguments in any key order is the same call', () => {
    expect(callSignature(call('t', { a: 1, b: 2 }))).toBe(callSignature(call('t', { b: 2, a: 1 })));
  });

  it('regression: a cache stub is cache-answered, a plain result is not', () => {
    expect(isCacheAnswered({ ...call('read_file', {}), result: { covered: true } })).toBe(true);
    expect(isCacheAnswered({ ...call('read_file', {}), result: { ok: true } })).toBe(false);
  });
});
