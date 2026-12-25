import { expect, it } from 'vitest';
import { analyzeRunEfficiencyTool, type RunEfficiencyPort } from './analyzeRunEfficiencyTool.js';
import { buildCoreToolRegistry } from './core-tools.js';
import { toolSideEffect } from './tool-side-effect.js';
import { REGISTERED_TOOLS, staleClassifications, unclassifiedTools } from './tool-mutation.js';

const ctx = (runEfficiency?: RunEfficiencyPort) => ({ caps: { capabilities: new Set() }, ...(runEfficiency ? { runEfficiency } : {}) }) as never;

it('regression: a read-only tool the ENGINE registers (not in the core catalog), classified with every registered tool', () => {
  expect(toolSideEffect('analyze_run_efficiency')).toBe('read');
  // Offered only where deterministic review checks are granted (`schemasFor(caps)`), never to every run.
  expect(analyzeRunEfficiencyTool.requires).toEqual(['static-check']);
  expect(buildCoreToolRegistry().has('analyze_run_efficiency')).toBe(false);
  expect(REGISTERED_TOOLS).toContain(analyzeRunEfficiencyTool);
  expect(unclassifiedTools(REGISTERED_TOOLS)).toEqual([]);
  expect(staleClassifications(REGISTERED_TOOLS)).toEqual([]);
});

it('answers unavailable, never a pass, on a surface that binds no analyzer', async () => {
  const result = await analyzeRunEfficiencyTool.execute({}, ctx());
  expect(result.isError).toBe(true);
  expect(result.data).toMatchObject({ ok: false, status: 'unavailable' });
});

it('answers unmeasured when the run has no trace', async () => {
  const result = await analyzeRunEfficiencyTool.execute({}, ctx({ analyze: () => undefined }));
  expect(result.data).toMatchObject({ ok: false, status: 'unmeasured' });
});

it('hands the trace and budgets to the bound analyzer and returns its report', async () => {
  const seen: unknown[] = [];
  const report = { findings: [], measured: ['efficiency.cardinality-exceeded'], unmeasured: [] };
  const trace = { spans: [{ stage: 'kernel', ms: 1, startedAt: 0, step: 0 }] };
  const result = await analyzeRunEfficiencyTool.execute({ trace, budgets: { orchestrationP50Ms: 50 } }, ctx({ analyze: (t, b) => { seen.push(t, b); return report; } }));
  expect(seen).toEqual([trace, { orchestrationP50Ms: 50 }]);
  expect(result.data).toEqual({ ok: true, ...report });
});

it('regression: a malformed trace or budget the analyzer refuses is a TOOL ERROR, not a report and not a thrown dispatch', async () => {
  const result = await analyzeRunEfficiencyTool.execute({ budgets: { orchestrationP50Ms: -1 } }, ctx({ analyze: () => { throw new Error('budgets.orchestrationP50Ms must be a finite non-negative number'); } }));
  expect(result.isError).toBe(true);
  expect(result.data).toMatchObject({ ok: false, status: 'invalid', error: expect.stringContaining('orchestrationP50Ms') });
});

it("separates performance analysis from the trace and rejects mixed requests", async () => {
  const bound = ctx({ analyze: () => { throw new Error("unexpected trace analysis"); } });
  const performance = { samples: [{ size: 10, dbQueries: 4 }], limits: { dbQueries: { max: 1 } } };
  expect((await analyzeRunEfficiencyTool.execute({ performance }, bound)).data)
    .toMatchObject({ ok: false, source: "supplied", status: "fail" });
  expect((await analyzeRunEfficiencyTool.execute({ performance, trace: {} }, bound)).isError).toBe(true);
  expect((await analyzeRunEfficiencyTool.execute({ performance: {} }, bound)).data)
    .toMatchObject({ ok: true, source: "registry", status: "pass" });
});
