import { describe, expect, it } from 'vitest';
import type { RunOutcome, RunState } from '@builderforce/agent-run';
import { StreamInterruptedError } from '../streamChatCompletion';
import type { BrainRunContext } from '../runStore/brainRunContext';
import { makeCell } from '../runStore/runCell';
import { settleBrainRun } from './brainSettle';
import type { LastTurn } from './brainTurn';
import { brainEventSink } from './eventSink';

// VS Code chat #128305: the ship gate sent a complete final report back, the re-prompt (no tools on offer) ended in an xAI
// doom-loop StreamInterruptedError, and the run settled as an ERROR although its answer already existed.

it('delivers the same deck for a tool-free answer and persists the board link once', async () => {
  const run = runCtx();
  const decks: unknown[] = [];
  Object.assign(run, { convo: [] });
  Object.assign(run.req, {
    userTurn: 'Create slides about progress',
    persistence: {
      deliverSlides: async (deck: unknown) => { decks.push(deck); return '[Status](/create/board)'; },
      sendMessages: async (_id: unknown, rows: unknown[]) => rows,
    },
  });
  const output = 'Slide 1: Status\n- Ready';
  await settleBrainRun(run, { kind: 'finished', output, state: {} as RunState } as RunOutcome, { step: 1 });
  expect(decks).toEqual([{ title: 'Status', markdown: '## Status\n- Ready' }]);
  expect(run.c.appended.map(row => row.content)).toEqual([output + '\n\n[Status](/create/board)']);
});

const KEPT = 'loop.reprompt_failed_answer_kept';
const failed: RunOutcome = { kind: 'failed', reason: 'stream interrupted', state: {} as RunState };

function runCtx(activity: unknown[] = []): BrainRunContext {
  return { c: makeCell(), chatId: 'chat', req: { onActivity: (id: unknown) => activity.push(id) }, policy: { model: 'xai-oauth/grok-4.7' } } as unknown as BrainRunContext;
}

const doomLoop = () => new StreamInterruptedError('stream ended (xAI doom-loop check: tail_repetition:64@response)', 'xai-oauth/grok-4.7');

describe('regression: chat #128305 — a failed re-prompt never destroys the answer it was sent back from', () => {
  it('regression: a gate re-prompt that fails with StreamInterruptedError settles quietly on the sent-back answer, with a trace step', async () => {
    const activity: unknown[] = [];
    const run = runCtx(activity);
    const last: LastTurn = { step: 22, error: doomLoop(), sentBackAnswer: { step: 21 } };
    await expect(settleBrainRun(run, failed, last)).resolves.toBeUndefined();
    // It settles as a reply does: the host is told the chat had activity.
    expect(activity).toEqual(['chat']);
    const step = run.c.trace.find((s) => s.label === KEPT);
    expect(step?.args).toMatchObject({ model: 'xai-oauth/grok-4.7', step: 22 });
    expect(step?.result).toMatch(/failed on xai-oauth\/grok-4\.7 \(stream ended/);
    // The answer was saved when it was sent back: settling never writes it a second time.
    expect(run.c.transcript).toEqual([]);
  });

  it('a provider failure with no answer sent back still fails the run with the error as thrown', async () => {
    const error = doomLoop();
    await expect(settleBrainRun(runCtx(), failed, { step: 22, error })).rejects.toBe(error);
  });

  it('a non-provider failure after a sent-back answer still throws', async () => {
    const run = runCtx();
    const error = new Error('a bug');
    await expect(settleBrainRun(run, failed, { step: 22, error, sentBackAnswer: { step: 21 } })).rejects.toBe(error);
    expect(run.c.trace.some((s) => s.label === KEPT)).toBe(false);
  });
});

it('records a typed blocker on the Brain timeline and settles it as an incomplete run', async () => {
  const run = runCtx();
  const blocker = { reason: 'access_denied', evidence: 'Workspace rejected the edit.', nextAction: 'Grant write access.' } as const;
  const reason = `${blocker.evidence}\n${blocker.nextAction}`;
  await brainEventSink(run.c).emit({ kind: 'run.blocked', step: 22, report: blocker });
  await expect(settleBrainRun(run, { kind: 'failed', reason, blocker, state: {} as RunState }, {
    step: 22, error: doomLoop(), sentBackAnswer: { step: 21 },
  })).rejects.toThrow(reason);
  expect(run.c.trace.find((step) => step.label === 'run.blocked')).toMatchObject({ args: { step: 22, ...blocker } });
  expect(run.c.trace.some((step) => step.label === KEPT)).toBe(false);
  expect(run.c.transcript).toEqual([]);
});
