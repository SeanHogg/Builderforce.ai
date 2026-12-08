import { describe, expect, it, vi } from 'vitest';
import type { BrainTraceEvent } from '@seanhogg/builderforce-brain-embedded';
import type { DeliveryTurn } from '@builderforce/agent-run';
import { canvasDeliveryLedger } from './canvasDelivery';
import { MAX_INTERRUPTED_TURN_RECOVERIES } from './canvasAiTurnBudget';
import type { CanvasRun } from './canvasAiRun';

const notices = {
  responseTruncatedRetry: (attempt: number, max: number) => `truncated ${attempt}/${max}`,
  toolCallUnreadableRetry: (attempt: number, max: number) => `unreadable ${attempt}/${max}`,
  buildNotAuthored: 'build not authored',
};

function ledgerFor(onTrace: (event: BrainTraceEvent) => void) {
  const run = {
    options: { prompt: 'improve the UI', conversation: [], onTrace },
    notices,
    byName: new Map(),
    mutationRequested: false,
    speakerLabels: [],
    requestedPages: null,
    documentWords: null,
    documentWordCountExact: false,
    finalText: '',
    truncatedOnce: false,
    lastFinishReason: 'length',
    buildTurn: false,
    buildAuthored: false,
    canvasChanged: false,
  } as unknown as CanvasRun;
  return { run, ledger: canvasDeliveryLedger(run) };
}

const interruptedRung = (ledger: ReturnType<typeof canvasDeliveryLedger>, interruption: 'truncated' | 'malformed') =>
  ledger.rungs({ content: '', model: 'nvidia/nemotron-3.5-super-vl:free', interruption } as unknown as DeliveryTurn).find((rung) => rung.id === 'canvas.interrupted')!;

describe('canvasDeliveryLedger — the interrupted-turn rung', () => {
  it('regression: a truncated re-statement is a NON-error notice in the viewer\'s language, with the facts kept in result', () => {
    const onTrace = vi.fn();
    const { ledger } = ledgerFor(onTrace);

    interruptedRung(ledger, 'truncated').onRestate!(1);

    const event = onTrace.mock.calls[0]![0] as BrainTraceEvent;
    expect(event.category).not.toBe('error');
    expect(event.isError).toBe(false);
    expect(event.label).toBe(`truncated 1/${MAX_INTERRUPTED_TURN_RECOVERIES}`);
    expect(event.result).toEqual({ finishReason: 'length', model: 'nvidia/nemotron-3.5-super-vl:free', attempt: 1 });
  });

  it('regression: an unreadable tool call is a non-error notice too, with its own sentence', () => {
    const onTrace = vi.fn();
    const { ledger } = ledgerFor(onTrace);

    interruptedRung(ledger, 'malformed').onRestate!(2);

    const event = onTrace.mock.calls[0]![0] as BrainTraceEvent;
    expect(event.isError).toBe(false);
    expect(event.label).toBe(`unreadable 2/${MAX_INTERRUPTED_TURN_RECOVERIES}`);
    expect(event.result).toMatchObject({ attempt: 2 });
  });

  it('still widens the output ceiling for the rest of the turn when a response is truncated', () => {
    const { run, ledger } = ledgerFor(vi.fn());

    interruptedRung(ledger, 'truncated');

    expect(run.truncatedOnce).toBe(true);
  });
});
