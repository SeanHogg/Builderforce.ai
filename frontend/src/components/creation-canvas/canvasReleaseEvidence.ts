import type { CreationFlowNode } from './CreationNode';
import type { Edge } from '@/domains/canvas/domain/boardGraph';
import { readTestCases, relowerCase } from '@/lib/canvasQa';

/**
 * The Playwright source a QA object exports as.
 *
 * A `testCase` is its own spec. A `testPlan` is every case connected to it, joined
 * into ONE file with a single import — because a suite is taken away as a file, not
 * as one download per card, and because N files each re-importing `@playwright/test`
 * is not what a person would have written.
 *
 * Re-lowered from `steps` rather than trusting the stored `spec` when the two could
 * disagree: `relowerCase` is the single generator, so an edited step list cannot
 * export yesterday's assertions.
 */
export function canvasSpecSource(
  target: CreationFlowNode,
  nodes: readonly CreationFlowNode[],
  edges: readonly Edge[],
): string | null {
  const specOf = (node: CreationFlowNode): string | null => {
    const [restored] = readTestCases([{
      title: node.data.title,
      steps: node.data.steps,
      route: node.data.route,
      spec: node.data.spec,
      priority: node.data.priority,
    }]);
    if (!restored) return null;
    // A stored spec that came back from the QA library (persona-aware, possibly
    // model-written) wins; otherwise the deterministic lowering of the steps.
    return restored.steps.length ? relowerCase(restored).spec : restored.spec;
  };

  if (target.data.kind === 'testCase') return specOf(target);
  if (target.data.kind !== 'testPlan') return null;

  const memberIds = new Set(edges.filter((edge) => edge.source === target.id).map((edge) => edge.target));
  const cases = nodes.filter((node) => node.data.kind === 'testCase' && memberIds.has(node.id));
  const specs = cases.map(specOf).filter((spec): spec is string => !!spec);
  if (!specs.length) return null;
  const bodies = specs.map((spec) => spec.split('\n').filter((line) => !line.startsWith('import ')).join('\n').trim());
  return [`import { test, expect } from '@playwright/test';`, '', ...bodies].join('\n') + '\n';
}
