/**
 * PRD 51 - the seams a surface that is not a chat (the canvas) drives the ONE `startRun` through: a string run key, extra delivery rungs,
 * the `afterSettle` port and the kernel's single `run.retry` step. Each `regression:` test pins a behaviour the canvas's own runner used to
 * supply and the shared path now owns.
 */

import { beforeEach, describe, expect, it } from 'vitest';
import { resetRunSteering } from '@builderforce/agent-run';
import type { BrainMessage } from '../types';
import type { StreamChatResult } from '../streamChatCompletion';
import { getCell } from './runCells';
import { workflowMetricsIn } from '../workflowDiagnostics';
import { isRunning, resetBrainRunStore } from './runControl';
import { startRun } from './startRun';
import type { BrainRunRequest, BrainRunSettled, BrainStreamFn } from './runTypes';
import { STRING_KEY_CHAT_ID } from '../runLineage';

beforeEach(() => {
  resetBrainRunStore();
  resetRunSteering();
});

const KEY = 'canvas:session-1';

const result = (over: Partial<StreamChatResult>): StreamChatResult => ({ text: '', toolCalls: [], finishReason: 'stop', resolvedModel: 'model-a', ...over });

/** A host: scripted model turns, a persistence port that records every row, and the request the surface would build. */
function host(turns: StreamChatResult[], over: Partial<BrainRunRequest> = {}) {
  const wire: unknown[] = [];
  const rows: Array<{ chatId: number; role: string; content: string }> = [];
  let taken = 0;
  let id = 0;
  const stream: BrainStreamFn = async (opts) => {
    wire.push(opts);
    const turn = turns[taken] ?? turns[turns.length - 1]!;
    taken += 1;
    return turn;
  };
  const persistence: BrainRunRequest['persistence'] = {
    sendMessages: async (chatId, batch) => batch.map((row) => {
      rows.push({ chatId, role: row.role, content: row.content });
      id += 1;
      return { id, chatId, createdAt: '', metadata: row.metadata ?? null, seq: id, ...row } as unknown as BrainMessage;
    }),
  };
  const request: BrainRunRequest = {
    entryPoint: 'canvas',
    resolvedSystemPrompt: 'You are the canvas Brain.',
    stream,
    persistence,
    serverChatId: null,
    userTurn: 'add a node',
    tools: [{ type: 'function', function: { name: 'canvas_add_object', description: 'Add.', parameters: { type: 'object', properties: {} } } }],
    runTool: async () => ({ ok: true }),
    ...over,
  };
  return { request, rows, wire, calls: () => taken };
}

describe('startRun on a string run key (a canvas session)', () => {
  it('keeps the clone linked to its owner across host and kernel spans', async () => {
    const childLineage = { parentRunId: 'canvas:m1:brain', owner: 'Brain', depth: 1 };
    const h = host([result({ text: 'Done.' })], { runId: 'canvas:m1:child:1', childLineage });
    await startRun(KEY, h.request);
    const spans = workflowMetricsIn(getCell(KEY).workflow);
    expect(spans.map((s) => s.stage)).toEqual(expect.arrayContaining(['surface', 'route', 'kernel', 'settle']));
    for (const span of spans) expect(span).toMatchObject(childLineage);
  });

  it('runs, persists through the surface port and settles the cell under the string key', async () => {
    const h = host([result({ text: 'Done.' })]);
    expect(await startRun(KEY, h.request)).toBe('ran');
    expect(isRunning(KEY)).toBe(false);
    expect(h.rows.filter((r) => r.role === 'assistant').at(-1)?.content).toBe('Done.');
    // The key is the identity: the persistence port is handed the sentinel chat id, never a number that could name a server chat.
    expect(h.rows.every((r) => r.chatId === STRING_KEY_CHAT_ID)).toBe(true);
    expect(getCell(KEY).trace.length).toBeGreaterThan(0);
  });

  it('regression: a second start on the same key while one runs joins it instead of double-firing', async () => {
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => { release = resolve; });
    const slow = host([result({ text: 'late' })]);
    const original = slow.request.stream;
    slow.request.stream = async (opts, handlers) => { await gate; return original(opts, handlers); };
    const first = startRun(KEY, slow.request);
    const second = await startRun(KEY, host([result({ text: 'other' })]).request);
    expect(second).toBe('joined');
    release();
    await first;
  });

  it('regression: a chat id never leaves the machine for a string-keyed run (no server chat id in the call metadata)', async () => {
    const h = host([result({ text: 'ok' })]);
    await startRun(KEY, h.request);
    const metadata = (h.wire[0] as { metadata?: { chatId?: number } }).metadata;
    expect(metadata?.chatId).toBeUndefined();
  });
});

describe('BrainRunRequest.deliveryRungs', () => {
  it('regression: a surface rung walks the shared ladder - the first prose answer is sent back with the rung\'s words, the second is the answer', async () => {
    const h = host([result({ text: 'I would add a node.' }), result({ text: 'Added the node.' })], {
      deliveryRungs: {
        rungs: (turn) => [{ id: 'canvas.mutation', applies: turn.content.includes('I would'), restate: ['Act now: call canvas_add_object.'], quote: true, spent: 'fall' as const }],
        sticky: ['canvas.mutation'],
      },
    });
    await startRun(KEY, h.request);
    expect(h.calls()).toBe(2);
    expect(h.rows.filter((r) => r.role === 'assistant').at(-1)?.content).toBe('Added the node.');
    const sent = JSON.stringify(h.wire[1]);
    expect(sent).toContain('Act now: call canvas_add_object.');
  });

  it('a host that binds no surface rung walks exactly the shared rungs (the prose answer is final)', async () => {
    const h = host([result({ text: 'I would add a node.' })]);
    await startRun(KEY, h.request);
    expect(h.calls()).toBe(1);
  });
});

describe('BrainRunRequest.afterSettle', () => {
  it('is called once, after the shared settle, with the answer', async () => {
    const seen: BrainRunSettled[] = [];
    const h = host([result({ text: 'Done.' })], { afterSettle: (settled) => { seen.push(settled); } });
    await startRun(KEY, h.request);
    expect(seen).toEqual([{ kind: 'finished', answer: 'Done.', aborted: false }]);
    // The reply is saved BEFORE the port is told: the port reads a settled turn.
    expect(h.rows.some((r) => r.role === 'assistant' && r.content === 'Done.')).toBe(true);
  });

  it('regression: a throwing port is traced and swallowed - it can neither fail the run nor mask its answer', async () => {
    const h = host([result({ text: 'Done.' })], { afterSettle: () => { throw new Error('board write failed'); } });
    await startRun(KEY, h.request);
    const cell = getCell(KEY);
    expect(cell.error).toBe('');
    expect(cell.trace.find((e) => e.label === 'run.after_settle_failed')).toMatchObject({ isError: true, result: 'board write failed' });
  });

  it('is told a run the provider failed on, with the error, and the run still fails as it always did', async () => {
    const seen: BrainRunSettled[] = [];
    const stream: BrainStreamFn = async () => { throw new Error('provider down'); };
    const h = host([], { stream, afterSettle: (settled) => { seen.push(settled); } });
    await startRun(KEY, { ...h.request, stream });
    expect(seen).toHaveLength(1);
    expect(seen[0]!.kind).toBe('failed');
    expect(getCell(KEY).error).toContain('provider down');
  });
});

describe('the kernel\'s one run.retry step', () => {
  it('regression: a turn cut off by the output ceiling leaves ONE run.retry message step naming reason, attempt, max, finish reason and model', async () => {
    const h = host([result({ text: 'Half an ans', finishReason: 'length' }), result({ text: 'A whole answer.' })]);
    await startRun(KEY, h.request);
    const retries = getCell(KEY).trace.filter((e) => e.label === 'run.retry');
    expect(retries).toHaveLength(1);
    expect(retries[0]).toMatchObject({ category: 'message', result: { reason: 'truncated', attempt: 1, finishReason: 'length', model: 'model-a' } });
    expect((retries[0]!.result as { max: number }).max).toBeGreaterThan(0);
  });

  it('a turn that finished leaves no run.retry step', async () => {
    const h = host([result({ text: 'A whole answer.' })]);
    await startRun(KEY, h.request);
    expect(getCell(KEY).trace.some((e) => e.label === 'run.retry')).toBe(false);
  });
});
