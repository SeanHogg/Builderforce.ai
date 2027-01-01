import type { Edge } from '@/domains/canvas/domain/boardGraph';
import { QA_SEVERITIES, type QaFindingSeverity } from '@builderforce/creation-canvas-contract';
import type { CanvasObject } from '@/domains/canvas/domain/canvasObject';
import { type GateEvidence, readTestResults, summarizeRun } from '@/lib/canvasQa';

/**
 * The evidence a test plan's gate is judged on, gathered from the board.
 *
 * ONE collector, three readers: the `gate` action (which writes the verdict onto the
 * plan), the JSON export (which hands the same verdict to the release-audit CLI) and
 * the plan's own checks when a person goes inside it. A second collector would be a
 * second definition of "an open defect", and the CLI would eventually certify
 * something the board was calling red.
 *
 * Runs and audits must be CONNECTED to the plan — evidence for one release is not
 * evidence for another. Defects are the whole board's, because a defect found
 * anywhere still blocks the thing it was found in.
 */
export function releaseGateEvidence(
  plan: CanvasObject,
  nodes: readonly CanvasObject[],
  edges: readonly Edge[],
): GateEvidence {
  const connected = new Set(edges.filter((edge) => edge.source === plan.id).map((edge) => edge.target));
  return {
    runs: nodes
      .filter((node) => node.data.kind === 'testRun' && connected.has(node.id))
      .map((node) => ({ ...summarizeRun(readTestResults(node.data.results)), finishedAt: String(node.data.finishedAt ?? '') }))
      .sort((a, b) => b.finishedAt.localeCompare(a.finishedAt)),
    defects: nodes
      .filter((node) => node.data.kind === 'defect')
      .map((node) => ({
        severity: QA_SEVERITIES.includes(node.data.severity as QaFindingSeverity) ? node.data.severity as QaFindingSeverity : 'medium',
        status: String(node.data.status ?? 'open'),
      })),
    audits: nodes
      .filter((node) => node.data.kind === 'diagnostics' && connected.has(node.id) && Array.isArray(node.data.auditFindings))
      .map((node) => ({ passed: node.data.auditPassed === true })),
    signOffs: (Array.isArray(plan.data.signOffs) ? plan.data.signOffs : []).flatMap((entry) => {
      const record = entry as { owner?: unknown; approvedAt?: unknown };
      return typeof record?.owner === 'string' && typeof record.approvedAt === 'string'
        ? [{ owner: record.owner, approvedAt: record.approvedAt }]
        : [];
    }),
  };
}
