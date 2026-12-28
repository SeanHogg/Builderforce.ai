import { formatDuration, type TimelineNode } from '../timelineModel';
import { commandOf } from '../toolStepView';
import { isExecutionNode, type ExecutionNode } from './executionNodes';
import type { RetryLabels } from './retryStep';

export type ToolNode = Extract<TimelineNode, { kind: 'tool' }>;
export type RetryNode = Extract<TimelineNode, { kind: 'retry' }>;

/**
 * ONE collapsed section of a turn's executions - thinking, tool calls, `run.retry` lines and the recall / learn /
 * reconcile memory steps - drawn above the reply the turn ends in.
 */
export interface ToolGroup {
  kind: 'toolGroup';
  key: string;
  /** Every execution of the stretch, in the order they happened. */
  items: ExecutionNode[];
  /** The stretch's tool calls (a view over {@link items}), for the summary and the failure count. */
  tools: ToolNode[];
}

export type GroupedRow = Exclude<TimelineNode, ExecutionNode> | ToolGroup;

/** Group only adjacent executions; narration, questions and runtime notices stay in order.
 * Applied after windowing so a collapsed group cannot bypass the transcript's DOM limit. */
export function groupToolNodes(nodes: readonly TimelineNode[]): GroupedRow[] {
  const rows: GroupedRow[] = [];
  for (const node of nodes) {
    // The Canvas reports the failed completion again when the turn settles. Keep both diagnostic events.
    if (node.kind === 'error' && node.label === 'canvas.turn') {
      const prior = rows[rows.length - 1];
      if (prior?.kind === 'error' && prior.label === 'llm.complete'
        && prior.message.trim().replace(/^Error:\s*/, '') === node.message.trim().replace(/^Error:\s*/, '')) continue;
    }
    if (!isExecutionNode(node)) { rows.push(node); continue; }
    let group = rows[rows.length - 1];
    if (group?.kind !== 'toolGroup') {
      group = { kind: 'toolGroup', key: `tools:${node.key}`, items: [], tools: [] };
      rows.push(group);
    }
    group.items.push(node);
    if (node.kind === 'tool') group.tools.push(node);
  }
  return rows;
}

/** A group's rows in the order they happened. */
export function groupItems(group: ToolGroup): readonly ExecutionNode[] {
  return group.items;
}

export interface ToolGroupLabels extends RetryLabels {
  toolGroupCommands: string;
  toolGroupUsed: string;
  toolGroupFailed: string;
  /** A stretch that retried - must contain `{count}`. */
  toolGroupRetried: string;
  /** A stretch's memory steps (recall / learn / reconcile) - must contain `{count}`. */
  toolGroupMemory: string;
  /** "Thought for {duration}" - must contain the literal `{duration}` token. */
  thoughtFor: string;
}

/** The parts of a group's summary that are not tool calls. */
export interface GroupSummaryExtras {
  /** Total thinking time, when the stretch had any thinking. */
  thoughtMs?: number;
  /** How many memory steps the stretch had. */
  memory?: number;
}

export function toolGroupSummary(tools: readonly ToolNode[], labels: ToolGroupLabels, retries = 0, extras: GroupSummaryExtras = {}): string {
  const commands = tools.filter((node) => commandOf(node.args) !== null).length;
  const others = tools.filter((node) => commandOf(node.args) === null);
  const parts: string[] = [];
  if (extras.thoughtMs !== undefined) parts.push(labels.thoughtFor.replace('{duration}', formatDuration(extras.thoughtMs)));
  if (others.length) parts.push(labels.toolGroupUsed
    .replace('{tools}', [...new Set(others.map((node) => node.label))].join(', '))
    .replace('{count}', String(others.length)));
  if (commands) parts.push(labels.toolGroupCommands.replace('{count}', String(commands)));
  if (extras.memory) parts.push(labels.toolGroupMemory.replace('{count}', String(extras.memory)));
  if (retries) parts.push(labels.toolGroupRetried.replace('{count}', String(retries)));
  return parts.join(' · ');
}

/** The one line a collapsed group shows: what the turn thought, used, remembered and retried. */
export function executionGroupSummary(group: ToolGroup, labels: ToolGroupLabels): string {
  let thoughtMs: number | undefined;
  let memory = 0;
  let retries = 0;
  for (const item of group.items) {
    if (item.kind === 'thinking') thoughtMs = (thoughtMs ?? 0) + (item.durationMs ?? 0);
    else if (item.kind === 'retry') retries += 1;
    else if (item.kind !== 'tool') memory += 1;
  }
  return toolGroupSummary(group.tools, labels, retries, { ...(thoughtMs !== undefined ? { thoughtMs } : {}), memory });
}
