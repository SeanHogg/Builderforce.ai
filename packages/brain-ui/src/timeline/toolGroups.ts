import type { TimelineNode } from '../timelineModel';
import { commandOf } from '../toolStepView';

export type ToolNode = Extract<TimelineNode, { kind: 'tool' }>;
export type RetryNode = Extract<TimelineNode, { kind: 'retry' }>;
export interface ToolGroup {
  kind: 'toolGroup';
  key: string;
  tools: ToolNode[];
  /** `run.retry` lines of the same stretch; present only when the stretch had one. */
  retries?: RetryNode[];
}

/** Group only adjacent calls (and their retry lines); narration, questions and runtime notices stay in order.
 * Applied after windowing so a collapsed group cannot bypass the transcript's DOM limit. */
export function groupToolNodes(nodes: readonly TimelineNode[]): (Exclude<TimelineNode, ToolNode | RetryNode> | ToolGroup)[] {
  const rows: (Exclude<TimelineNode, ToolNode | RetryNode> | ToolGroup)[] = [];
  for (const node of nodes) {
    if (node.kind !== 'tool' && node.kind !== 'retry') { rows.push(node); continue; }
    let group = rows[rows.length - 1];
    if (group?.kind !== 'toolGroup') {
      group = { kind: 'toolGroup', key: `tools:${node.key}`, tools: [] };
      rows.push(group);
    }
    if (node.kind === 'tool') group.tools.push(node);
    else (group.retries ??= []).push(node);
  }
  return rows;
}

/** A group's rows in the order they happened: calls and retry lines merged by time (a call first on a tie). */
export function groupItems(group: ToolGroup): (ToolNode | RetryNode)[] {
  if (!group.retries) return group.tools;
  const rank = (n: ToolNode | RetryNode) => (n.kind === 'tool' ? 0 : 1);
  return [...group.tools, ...group.retries].sort((a, b) => a.ts - b.ts || rank(a) - rank(b));
}

export interface ToolGroupLabels {
  toolGroupCommands: string;
  toolGroupUsed: string;
  toolGroupFailed: string;
  /** A stretch that retried — must contain `{count}`. */
  toolGroupRetried: string;
}

export function toolGroupSummary(tools: readonly ToolNode[], labels: ToolGroupLabels, retries = 0): string {
  const commands = tools.filter((node) => commandOf(node.args) !== null).length;
  const others = tools.filter((node) => commandOf(node.args) === null);
  const parts: string[] = [];
  if (others.length) parts.push(labels.toolGroupUsed
    .replace('{tools}', [...new Set(others.map((node) => node.label))].join(', '))
    .replace('{count}', String(others.length)));
  if (commands) parts.push(labels.toolGroupCommands.replace('{count}', String(commands)));
  if (retries) parts.push(labels.toolGroupRetried.replace('{count}', String(retries)));
  return parts.join(' · ');
}
