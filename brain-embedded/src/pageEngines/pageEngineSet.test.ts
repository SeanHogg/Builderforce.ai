import { describe, expect, it } from 'vitest';
import { createPageEngineSet } from './pageEngineSet';

describe('createPageEngineSet — engines', () => {
  it('regression: the set carries the raw engines; prefix-KV reuse is the bfi engine\'s own (Rust prefix.rs), not a TS decorator', () => {
    const { engines } = createPageEngineSet();
    expect(engines.map((e) => e.runtime)).toEqual(['webllm', 'browser']);
    for (const engine of engines) expect('kv' in engine).toBe(false);
  });
});
