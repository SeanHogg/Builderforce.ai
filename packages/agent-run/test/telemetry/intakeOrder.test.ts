import { expect, it } from 'vitest';
import { openRun } from '../../src/openRun.js';
import { TEST_POLICY, TEST_TASK, schemas } from '../support/policyContext.js';
import type { RunPorts } from '../../src/contract.js';

it('regression: decide the route before seeding policy and composing modules, then resume without rerouting', async () => {
  const stages: string[] = [];
  const checks: string[] = [];
  let turns = 0;
  const ports: RunPorts = {
    model: { complete: async () => ++turns === 1
      ? { content: '', toolCalls: [{ id: 'r', name: 'list_files', arguments: '{}' }] }
      : { content: 'done' } },
    platform: { closed: true, selection: { query: '', limit: 10, required: new Set<string>() }, schemas: () => schemas(['list_files']), execute: async () => ({ data: [] }) },
    store: { load: () => undefined, save() {} },
    context: { pack: () => ({ focus: [], facts: [], recall: [] }) },
    human: { ask: async () => ({ kind: 'paused' }) },
    events: { emit() {}, workflow(metric) { if (metric.status !== 'running') return;
      stages.push(metric.stage);
      if (metric.stage === 'dispatch') checks.push(metric.operation ?? 'execute'); } },
  };
  const input = { task: { ...TEST_TASK, prompt: 'List the files' }, policy: TEST_POLICY, ports };
  const first = await openRun({ ...input, maxSteps: 1 });
  expect(first.kind, first.kind === 'failed' ? first.reason : '').toBe('yielded');
  expect(stages.slice(0, 3)).toEqual(['route', 'start', 'compose']);
  expect(checks).toEqual(['governance_check', 'platform_preflight', 'execute']);
  stages.length = 0;
  const second = await openRun({ ...input, resume: first.state });
  expect(second.kind).toBe('finished');
  expect(stages.slice(0, 2)).toEqual(['start', 'compose']);
  expect(stages).not.toContain('route');
  expect(stages).not.toContain('opening');
});
