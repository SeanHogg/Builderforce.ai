import { describe, expect, it } from 'vitest';
import type { Edge } from '@/domains/canvas/domain/boardGraph';
import type { CanvasObject } from '@/domains/canvas/domain/canvasObject';
import { releaseGateEvidence } from './releaseGateEvidence';

const node = (id: string, kind: CanvasObject['data']['kind'], data: Record<string, unknown> = {}): CanvasObject =>
  ({ id, type: 'creation', position: { x: 0, y: 0 }, data: { kind, title: id, ...data } });
const edge = (source: string, target: string): Edge => ({ id: `${source}-${target}`, source, target });

describe('releaseGateEvidence', () => {
  it('reads runs and audits connected to the plan, newest run first, and every defect on the board', () => {
    const plan = node('plan', 'testPlan', { signOffs: [{ owner: 'QA', approvedAt: '2026-12-01' }, { owner: 'Dev' }, null] });
    const nodes = [
      plan,
      node('old', 'testRun', { finishedAt: '2026-11-01' }), node('new', 'testRun', { finishedAt: '2026-12-01' }), node('elsewhere', 'testRun', { finishedAt: '2026-12-30' }),
      node('audit', 'diagnostics', { auditFindings: [], auditPassed: true }), node('plain', 'diagnostics'),
      node('bug', 'defect', { severity: 'not-a-severity' }),
    ];
    const evidence = releaseGateEvidence(plan, nodes, ['old', 'new', 'audit', 'plain'].map((id) => edge('plan', id)));
    expect(evidence.runs.map(({ finishedAt }) => finishedAt)).toEqual(['2026-12-01', '2026-11-01']);
    expect(evidence.audits).toEqual([{ passed: true }]);
    expect(evidence.defects).toEqual([{ severity: 'medium', status: 'open' }]);
    expect(evidence.signOffs).toEqual([{ owner: 'QA', approvedAt: '2026-12-01' }]);
  });
});
