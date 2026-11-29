import { describe, expect, it } from 'vitest';
import { createPageEngineSet } from './pageEngineSet';

describe('createPageEngineSet — KV prefix cache wiring', () => {
  it('regression: every engine in the set is the prefix-cache decorator over a real engine', () => {
    const { engines } = createPageEngineSet();
    expect(engines.map((e) => e.runtime)).toEqual(['webllm', 'browser']);
    for (const engine of engines) {
      // `withPrefixCache` is `Object.create(engine, …)`: the raw engine is the prototype.
      const raw = Object.getPrototypeOf(engine) as { runtime?: string; chatCompletions?: unknown };
      expect(raw.runtime).toBe(engine.runtime);
      expect(raw.chatCompletions).toBeTypeOf('function');
      expect(Object.hasOwn(engine, 'chatCompletions')).toBe(true);
    }
  });

  it('an engine without a kv port is unchanged by the decoration', () => {
    const { engines } = createPageEngineSet();
    for (const engine of engines) expect(engine.kv).toBeUndefined();
  });
});
