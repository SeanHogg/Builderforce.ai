/**
 * The per-schema JSON length (`jsonListChars.ts`) and the callers moved onto it: every figure is what a whole-list `JSON.stringify`
 * gave before, element by element and list by list.
 */
import { describe, expect, it, vi } from 'vitest';
import { jsonChars, jsonListChars } from '../src/jsonListChars.js';
import { toolsTokensOf } from '../src/policy/compaction/compact.js';
import { defaultEstimateTokens } from '../src/policy/compaction/pack.js';

const schema = (i: number) => ({ type: 'function', function: { name: `tool_${i}`, description: `Tool ${i}`, parameters: { type: 'object', properties: {} } } });

describe('jsonListChars', () => {
  it('an element with toJSON is serialized under its own index key, as the array does', () => {
    const keyed = { toJSON: (key: string) => `at-${key}-${'x'.repeat(Number(key))}` };
    const nothing = { toJSON: () => undefined };
    const nested = { toJSON: () => ({ inner: [1, 2, 3] }) };
    const lists: unknown[][] = [[keyed], [schema(0), keyed], [schema(0), schema(1), keyed, keyed], [nothing], [schema(1), nothing, nested, new Date(0)]];
    for (const list of lists) expect(jsonListChars(list)).toBe(JSON.stringify(list).length);
  });

  it('an element with toJSON is asked again on every count (what it writes may change)', () => {
    let size = 1;
    const growing = { toJSON: () => 'y'.repeat(size) };
    const list = [schema(0), growing];
    expect(jsonListChars(list)).toBe(JSON.stringify(list).length);
    size = 50;
    expect(jsonListChars(list)).toBe(JSON.stringify(list).length);
  });

  it('regression: a changed schema is a new object, and is counted again', () => {
    const list = [schema(0), schema(1), schema(2)];
    expect(jsonListChars(list)).toBe(JSON.stringify(list).length);
    const changed = [list[0]!, { ...list[1]!, function: { ...list[1]!.function, description: 'a much longer description '.repeat(10) } }, list[2]!];
    expect(jsonListChars(changed)).toBe(JSON.stringify(changed).length);
    expect(jsonListChars(changed)).toBeGreaterThan(jsonListChars(list));
  });

  it('a schema already seen is not serialized again, in any list', () => {
    const all = Array.from({ length: 6 }, (_, i) => schema(i));
    jsonListChars(all);
    const stringify = vi.spyOn(JSON, 'stringify');
    expect(jsonListChars([all[3]!, all[0]!])).toBeGreaterThan(0);
    expect(jsonListChars([...all].reverse())).toBeGreaterThan(0);
    expect(stringify).not.toHaveBeenCalled();
    stringify.mockRestore();
  });

  it('jsonChars is (JSON.stringify(value) ?? "").length for a list, an object, a primitive and what JSON cannot write', () => {
    const values: unknown[] = [[schema(0), schema(1)], [], schema(2), 'text', 42, true, null, undefined, () => 1, { toJSON: () => undefined }, Object.assign([1, 2], { toJSON: () => 'list' })];
    for (const value of values) expect(jsonChars(value)).toBe((JSON.stringify(value) ?? '').length);
  });
});

describe('callers moved onto the per-schema count (regression: same value as before)', () => {
  it("toolsTokensOf's non-list fallback is defaultEstimateTokens(JSON.stringify(tools) ?? '')", () => {
    for (const tools of [schema(0), { many: [schema(1), schema(2)] }, 'a tool spelled as text', 7]) {
      expect(toolsTokensOf(tools)).toBe(defaultEstimateTokens(JSON.stringify(tools) ?? ''));
    }
  });

  it("the model hand-off's tools figure (toolsTokensOf) is what run-policy's retired toolSchemaTokens gave it", () => {
    // The retired helper's formula, verbatim: estimate(JSON.stringify(schemas)) for a non-empty list, else 0.
    const retired = (schemas: readonly unknown[] | undefined) => (schemas && schemas.length > 0 ? defaultEstimateTokens(JSON.stringify(schemas)) : 0);
    const lists: Array<readonly unknown[] | undefined> = [undefined, [], [schema(0)], Array.from({ length: 12 }, (_, i) => schema(i)), [schema(3), schema(1)]];
    for (const tools of lists) expect(toolsTokensOf(tools)).toBe(retired(tools));
  });
});
