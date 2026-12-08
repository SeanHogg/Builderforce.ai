/**
 * Which transcript nodes are a turn's EXECUTIONS: thinking, tool calls, `run.retry` lines and the recall / learn /
 * reconcile memory steps. They are drawn in ONE collapsed group above the reply (`toolGroups.ts`), and the person's
 * "Show execution steps" preference decides whether that group exists at all. Everything else (the person's and the
 * Brain's messages, errors, a model hand-off, a context fold, a run milestone) is the conversation itself and always shows.
 *
 * Pure: no React.
 */

import type { TimelineNode } from '../timelineModel';

export type ExecutionNode = Extract<TimelineNode, { kind: 'tool' | 'retry' | 'thinking' | 'recall' | 'learn' | 'reconcile' }>;

const EXECUTION_KINDS: ReadonlySet<TimelineNode['kind']> = new Set(['tool', 'retry', 'thinking', 'recall', 'learn', 'reconcile']);

export function isExecutionNode(node: TimelineNode): node is ExecutionNode {
  return EXECUTION_KINDS.has(node.kind);
}

/** The transcript without its execution steps, for a reader who turned "Show execution steps" off. */
export function withoutExecutionNodes(nodes: readonly TimelineNode[]): TimelineNode[] {
  return nodes.filter((node) => !isExecutionNode(node));
}
