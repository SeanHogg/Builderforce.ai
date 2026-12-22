import { expect, it } from 'vitest';
import { buildCoreToolRegistry } from './core-tools.js';
import { evaluateImprovementTool } from './evaluateImprovementTool.js';
import { toolSideEffect } from './tool-side-effect.js';

const sample = { name: 'latency_ms', before: 15, after: 10 };
const review = async (metrics: unknown[], remaining = 1) =>
  (await evaluateImprovementTool.execute({ metrics, remaining }, { caps: { capabilities: new Set() } } as never)).data;

it('regression: the core exposes one offline read-only comparison', async () => {
  expect(buildCoreToolRegistry().has('evaluate_improvement')).toBe(true);
  expect(toolSideEffect('evaluate_improvement')).toBe('read');
  expect(evaluateImprovementTool.requires).toEqual([]);
  expect(await review([sample])).toMatchObject({ next: 'accept', results: [{ delta: -5 }] });
});

it('regression: no gain offsets a regression, and a missed target spends only available rounds', async () => {
  const miss = { name: 'copies', before: 3, after: 1, target: 0 };
  expect(await review([sample, miss])).toMatchObject({ next: 'repair' });
  expect(await review([sample, { ...miss, after: 0 }], 0)).toMatchObject({ next: 'accept' });
  expect(await review([{ ...sample, after: 16, target: 20 }], 0)).toMatchObject({ next: 'exhausted' });
});

it('regression: missing or invalid evidence cannot pass', async () => {
  expect(await review([])).toMatchObject({ next: 'unmeasured' });
  for (const invalid of [[sample, sample], [null], [{ ...sample, after: NaN }], [{ ...sample, before: -1 }]]) {
    await expect(review(invalid)).rejects.toThrow();
  }
  await expect(review([sample], -1)).rejects.toThrow();
});
