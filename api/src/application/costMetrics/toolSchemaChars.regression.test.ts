/**
 * The gateway's tool-schema sizes moved onto the agent's per-schema count (`jsonListChars`): the usage row's `tools` category
 * (`toolSchemaTokens`) and the catalog fit (`catalogTokenEstimator`) give exactly what their whole-list `JSON.stringify` gave.
 */
import { describe, expect, it, vi } from 'vitest';
import { estimateTokensFromChars } from '@builderforce/workload';

// The fallback's report, recorded instead of delivered (the real reporter would reach for a request scope).
const reported = vi.hoisted(() => [] as Array<{ operation: string; error: unknown }>);
vi.mock('../observability/caughtErrorReporter', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../observability/caughtErrorReporter')>()),
  reportedFallback: <T,>(fallback: T, details: { operation: string }) => (error: unknown) => { reported.push({ operation: details.operation, error }); return fallback; },
}));
import { toolSchemaTokens } from './contextCategories';
import { catalogTokenEstimator, estimateRequestTokens } from '../llm/requestFit';

const schema = (i: number) => ({ type: 'function', function: { name: `tool_${i}`, description: `Tool ${i}`, parameters: { type: 'object' } } });
const lists = [[schema(0)], Array.from({ length: 10 }, (_, i) => schema(i)), [schema(5), schema(1)]];

describe('tool schema sizes (regression: same value as before)', () => {
  it('toolSchemaTokens is estimateTokensFromChars(JSON.stringify(tools).length), 0 for none', () => {
    for (const tools of lists) expect(toolSchemaTokens(tools)).toBe(estimateTokensFromChars(JSON.stringify(tools).length));
    expect(toolSchemaTokens([])).toBe(0);
    expect(toolSchemaTokens(null)).toBe(0);
    expect(toolSchemaTokens(undefined)).toBe(0);
  });

  it('toolSchemaTokens still counts a list JSON cannot write as 0, and reports why', () => {
    reported.length = 0;
    const cyclic: Record<string, unknown> = { name: 'loop' };
    cyclic.self = cyclic;
    expect(toolSchemaTokens([cyclic])).toBe(0);
    expect(toolSchemaTokens([{ big: 1n }])).toBe(0);
    expect(reported.map((r) => r.operation)).toEqual(['toolSchemaTokens', 'toolSchemaTokens']);
    expect(reported.every((r) => r.error instanceof TypeError)).toBe(true);
  });

  it('catalogTokenEstimator gives what estimateRequestTokens(messages, tools) gives', () => {
    const messages = [{ role: 'user', content: 'hello there' }];
    for (const tools of [...lists, []]) expect(catalogTokenEstimator(tools)(messages)).toBe(estimateRequestTokens(messages, tools));
  });
});
