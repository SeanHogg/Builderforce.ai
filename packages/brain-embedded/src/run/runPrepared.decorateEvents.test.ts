/**
 * The run request's event seam (`BrainRunRequest.decorateEvents`, applied in `runPrepared.ts`): unset, the run binds the Brain's
 * own sink as it is; set, it observes the kernel's own events, the same `tool.dispatched` (tool, call id, result) on-prem's
 * `decorateEvents` observes, so the pipeline bench records a Brain run the way it records an on-prem one.
 */
import { beforeEach, describe, expect, it } from 'vitest';
import type { EventSink, RunEvent } from '@builderforce/agent-run';
import { getRunSnapshot, resetBrainRunStore, startRun } from '../brainRunStore';
import type { BrainRunRequest } from '../runStore/runTypes';

beforeEach(() => resetBrainRunStore());

const persistence = () => ({
  sendMessages: async (chatId: number, msgs: Array<{ role: string; content: string }>) => msgs.map((m, i) => ({ id: 9300 + i, chatId, createdAt: '', ...m })),
}) as never;

const TOOLS = ['read_file', 'write_file'].map((name) => ({ type: 'function' as const, function: { name, description: name, parameters: {} } }));

type Call = { id: string; name: string; args: string };

/** One turn of `calls` (asked twice: a first code change is re-asked of the coder, which answers alike), then a closing answer. */
function request(calls: Call[], ran: string[], extra: Partial<BrainRunRequest> = {}): BrainRunRequest {
  let turn = 0;
  return {
    entryPoint: 'vscode',
    resolvedSystemPrompt: 'sys',
    tools: TOOLS,
    runTool: async (name: string) => { ran.push(name); return { ok: true, content: `${name} result` }; },
    stream: async () => {
      turn += 1;
      return turn <= 2 ? { text: '', toolCalls: calls, finishReason: 'tool_calls' } : { text: 'Done.', toolCalls: [], finishReason: 'stop' };
    },
    persistence: persistence(),
    userTurn: 'read a.ts',
    ...extra,
  } as BrainRunRequest;
}

const READ: Call[] = [{ id: 'r1', name: 'read_file', args: JSON.stringify({ path: 'a.ts' }) }];
const labels = (chatId: number): string[] => getRunSnapshot(chatId).trace.map((step) => step.label);

describe('BrainRunRequest.decorateEvents', () => {
  it('regression: unset, the run is exactly the run it was: the same trace and the same calls as a run whose seam hands its sink back untouched', async () => {
    const plainRan: string[] = [];
    await startRun(4901, request(READ, plainRan));
    const seen: EventSink[] = [];
    const tappedRan: string[] = [];
    await startRun(4902, request(READ, tappedRan, { decorateEvents: (events) => { seen.push(events); return events; } }));
    expect(seen).toHaveLength(1);
    expect(tappedRan).toEqual(plainRan);
    expect(labels(4902)).toEqual(labels(4901));
  });

  it('regression: set, it observes a meta tool and a gate refusal as the kernel dispatched them, each with its own result, as on-prem does', async () => {
    const dispatched: Array<Extract<RunEvent, { kind: 'tool.dispatched' }>> = [];
    const ran: string[] = [];
    await startRun(4903, request([
      { id: 't1', name: 'tool_search', args: JSON.stringify({ query: 'files' }) },
      { id: 'w1', name: 'write_file', args: JSON.stringify({ path: 'a.ts', content: 'x' }) },
    ], ran, {
      opening: { gates: [{ id: 'no-writes', tool: 'write_file', effect: 'block', reason: 'writes are off' }] },
      decorateEvents: (events) => ({
        ...events,
        emit: (event, meta) => {
          if (event.kind === 'tool.dispatched') dispatched.push(event);
          return events.emit(event, meta);
        },
      }),
    } as Partial<BrainRunRequest>));
    const names = dispatched.map((event) => event.tool);
    expect(names).toContain('tool_search');
    const write = dispatched.find((event) => event.tool === 'write_file');
    expect(write?.callId).toBe('w1');
    expect(write?.result).toMatchObject({ ok: false, gate: 'no-writes' });
    // Neither reached the surface's dispatcher: the policy answered the one, the gate refused the other.
    expect(ran).not.toContain('write_file');
    expect(ran).not.toContain('tool_search');
  });
});
