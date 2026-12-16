/**
 * A run the preamble answered WITHOUT the kernel (the PreFetch gate's deterministic answer, a memory
 * answer adopted) says so on its execution path: one `outcome` span whose operation and executor name
 * who answered, timed from the start of the wait the answer came out of. Without it the path of such a
 * run stopped at `route` and read as a run that died before its first turn.
 */

import { recordWorkflowSpan } from '@builderforce/agent-run';
import { brainEventSink } from '../run/eventSink';
import type { RunCell } from './runCell';

export type PreambleAnswer = 'prefetch' | 'memory';

export function recordAnsweredSpan(c: RunCell, entryPoint: string, by: PreambleAnswer, startedAt: number): void {
  const operation = by === 'prefetch' ? 'answered_prefetch' : 'answered_memory';
  recordWorkflowSpan(brainEventSink(c), { runId: c.runId, entryPoint, step: 0, operation, executor: `answered:${by}` }, 'outcome', startedAt);
}
