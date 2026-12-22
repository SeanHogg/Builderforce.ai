import { expect, it } from 'vitest';
import { askCodeHealth } from '../../src/policy/finish/codeHealth.js';
import type { WorkflowMetric } from '../../src/telemetry/workflowMetrics.js';
import { policyCtx } from '../support/policyContext.js';

it('regression: records repair and recheck without exporting paths or repair text', async () => {
  const spans: WorkflowMetric[] = [];
  const ctx = policyCtx({ ports: { events: { emit() {}, workflow(m) { spans.push(m); } } } });
  const paths = ['private-path.ts'];
  await askCodeHealth(async () => 'private repair text', ctx, paths);
  await askCodeHealth(async () => null, ctx, paths);
  expect(spans.filter(s => s.status !== 'running')).toMatchObject([
    { stage: 'finish', operation: 'code_health', status: 'blocked', counters: { touchedFiles: 1, roundsSpent: 0, repairRequested: 1 } },
    { stage: 'finish', operation: 'code_health', status: 'completed', counters: { touchedFiles: 1, roundsSpent: 1, repairRequested: 0 } },
  ]);
  expect(JSON.stringify(spans)).not.toContain('private');
});
